// AWS cost snapshot. Runs once a day (and on deploy): asks Cost Explorer for
// last month's and this month's spend, by CloudFormation stack and service,
// and writes it to the site bucket as data/aws-costs.json for the stats page.
//
// Each stack belongs to one of the sites (STACK_PREFIXES). Costs no app stack
// owns (tax, Cost Explorer itself, the CDK bootstrap stack, anything made by
// hand) are "shared". Splitting by stack needs the aws:cloudformation:stack-name
// cost allocation tag active in Billing; until it is, every cost is shared.
//
// One Cost Explorer request per run ($0.01 each). The AWS SDK v3 comes with
// the Lambda Node.js runtime, so this file has no dependencies.
import { CostExplorerClient, GetCostAndUsageCommand } from '@aws-sdk/client-cost-explorer'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'

const BUCKET = process.env.SITE_BUCKET
const KEY = 'data/aws-costs.json'
const STACK_TAG = 'aws:cloudformation:stack-name'

// Site id (as in apps/web/data/sites.ts) -> the start of its stacks' names.
const STACK_PREFIXES = {
  home: ['HomepageStack'],
  pantheon: ['Pantheon'],
  'murder-board': ['MurderBoardStack'],
  'keybind-studio': ['KeybindStudio'],
}
const SHARED = 'shared'

// Cost Explorer's API is served from us-east-1 only.
const ce = new CostExplorerClient({ region: 'us-east-1' })
const s3 = new S3Client({})

const isoDate = (d) => d.toISOString().slice(0, 10)

function siteOfStack(stack) {
  for (const [site, prefixes] of Object.entries(STACK_PREFIXES)) {
    if (prefixes.some((p) => stack.startsWith(p))) return site
  }
  return SHARED
}

// Services sorted by cost, with amounts under half a cent left out.
function serviceList(byService) {
  const services = [...byService]
    .map(([name, amount]) => ({ name, amount }))
    .filter((s) => Math.abs(s.amount) >= 0.005)
    .sort((a, b) => b.amount - a.amount)
  return { total: services.reduce((sum, s) => sum + s.amount, 0), services }
}

function summarize(period, start, end) {
  const all = new Map()
  const bySite = new Map([...Object.keys(STACK_PREFIXES), SHARED].map((id) => [id, new Map()]))
  for (const g of period?.Groups ?? []) {
    // Keys are ["aws:cloudformation:stack-name$<stack>", "<service>"]; the
    // stack part is empty for a cost no stack owns.
    const stack = g.Keys[0].slice(STACK_TAG.length + 1)
    const service = g.Keys[1]
    const amount = Number(g.Metrics.UnblendedCost.Amount)
    const site = bySite.get(stack ? siteOfStack(stack) : SHARED)
    site.set(service, (site.get(service) ?? 0) + amount)
    all.set(service, (all.get(service) ?? 0) + amount)
  }
  return {
    start,
    end,
    ...serviceList(all),
    sites: Object.fromEntries([...bySite].map(([id, byService]) => [id, serviceList(byService)])),
  }
}

export async function handler() {
  const now = new Date()
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const thisMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
  const lastMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1))

  // End is exclusive. One request covers both months: last month's first day
  // up to today. On the 1st of a month that is last month alone.
  const results = []
  let token
  do {
    const res = await ce.send(
      new GetCostAndUsageCommand({
        TimePeriod: { Start: isoDate(lastMonth), End: isoDate(today) },
        Granularity: 'MONTHLY',
        Metrics: ['UnblendedCost'],
        GroupBy: [
          { Type: 'TAG', Key: STACK_TAG },
          { Type: 'DIMENSION', Key: 'SERVICE' },
        ],
        NextPageToken: token,
      }),
    )
    results.push(...(res.ResultsByTime ?? []))
    token = res.NextPageToken
  } while (token)

  // Pages can repeat a period with more groups: merge by start date.
  const byStart = new Map()
  for (const r of results) {
    const key = r.TimePeriod.Start
    const prev = byStart.get(key)
    byStart.set(key, prev ? { ...prev, Groups: [...prev.Groups, ...(r.Groups ?? [])] } : r)
  }

  const snapshot = {
    currency: 'USD',
    updatedAt: now.toISOString(),
    monthToDate: summarize(byStart.get(isoDate(thisMonth)), isoDate(thisMonth), isoDate(today)),
    lastMonth: summarize(byStart.get(isoDate(lastMonth)), isoDate(lastMonth), isoDate(thisMonth)),
  }

  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: KEY,
      Body: JSON.stringify(snapshot),
      ContentType: 'application/json',
      CacheControl: 'public, max-age=3600',
    }),
  )
  return { total: snapshot.monthToDate.total, services: snapshot.monthToDate.services.length }
}

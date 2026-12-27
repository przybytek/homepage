// AWS cost snapshot. Runs once a day (and on deploy): asks Cost Explorer for
// last month's and this month's spend by service, for the whole account, and
// writes it to the site bucket as data/aws-costs.json, which the homepage reads.
//
// One Cost Explorer request per run ($0.01 each). The AWS SDK v3 comes with
// the Lambda Node.js runtime, so this file has no dependencies.
import { CostExplorerClient, GetCostAndUsageCommand } from '@aws-sdk/client-cost-explorer'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'

const BUCKET = process.env.SITE_BUCKET
const KEY = 'data/aws-costs.json'

// Cost Explorer's API is served from us-east-1 only.
const ce = new CostExplorerClient({ region: 'us-east-1' })
const s3 = new S3Client({})

const isoDate = (d) => d.toISOString().slice(0, 10)

function summarize(period) {
  const services = (period?.Groups ?? [])
    .map((g) => ({
      name: g.Keys[0],
      amount: Number(g.Metrics.UnblendedCost.Amount),
    }))
    .filter((s) => Math.abs(s.amount) >= 0.005)
    .sort((a, b) => b.amount - a.amount)
  const total = services.reduce((sum, s) => sum + s.amount, 0)
  return {
    start: period?.TimePeriod?.Start ?? null,
    end: period?.TimePeriod?.End ?? null,
    total,
    services,
  }
}

export async function handler() {
  const now = new Date()
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const thisMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
  const lastMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1))

  // End is exclusive. One request covers both months: last month's first day
  // up to today. On the 1st of a month that is last month alone.
  const groups = []
  let token
  do {
    const res = await ce.send(
      new GetCostAndUsageCommand({
        TimePeriod: { Start: isoDate(lastMonth), End: isoDate(today) },
        Granularity: 'MONTHLY',
        Metrics: ['UnblendedCost'],
        GroupBy: [{ Type: 'DIMENSION', Key: 'SERVICE' }],
        NextPageToken: token,
      }),
    )
    groups.push(...(res.ResultsByTime ?? []))
    token = res.NextPageToken
  } while (token)

  // Pages can repeat a period with more groups: merge by start date.
  const byStart = new Map()
  for (const r of groups) {
    const key = r.TimePeriod.Start
    const prev = byStart.get(key)
    byStart.set(key, prev ? { ...prev, Groups: [...prev.Groups, ...(r.Groups ?? [])] } : r)
  }

  const current = byStart.get(isoDate(thisMonth))
  const snapshot = {
    currency: 'USD',
    updatedAt: now.toISOString(),
    monthToDate: current
      ? summarize(current)
      : { start: isoDate(thisMonth), end: isoDate(thisMonth), total: 0, services: [] },
    lastMonth: summarize(byStart.get(isoDate(lastMonth))),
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

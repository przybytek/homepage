// Visit counter for przybytek.com and the sites it links to. CloudFront sends
// two routes here (a Lambda function URL):
//
//   GET /api/hit?site=<id>  a browser sends one per visit, from any of the
//                           sites; adds 1 to that site's all-time, today's
//                           and the visitor's country's counters
//   GET /api/visits         every site's totals, for the stats page
//                           (CloudFront caches it)
//
// Only counts are kept: no IP address, cookie or other identifier. The country
// comes from CloudFront's CloudFront-Viewer-Country header.
//
// The AWS SDK v3 comes with the Lambda Node.js runtime, so this file has no
// dependencies and needs no bundling.
import { DynamoDBClient, ScanCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb'

const TABLE = process.env.TABLE_NAME
const db = new DynamoDBClient({})
const DAYS_SHOWN = 30

// The sites that may count visits here. Same ids as apps/web/data/sites.ts.
const SITES = ['home', 'pantheon', 'murder-board', 'keybind-studio']

const reply = (statusCode, body, cacheControl = 'no-store') => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': cacheControl },
  body: JSON.stringify(body),
})

const isoDate = (d) => d.toISOString().slice(0, 10)

const increment = (pk) =>
  db.send(
    new UpdateItemCommand({
      TableName: TABLE,
      Key: { pk: { S: pk } },
      UpdateExpression: 'ADD n :one',
      ExpressionAttributeValues: { ':one': { N: '1' } },
    }),
  )

async function hit(event) {
  const site = event.queryStringParameters?.site ?? 'home'
  // Other sites call this from their own pages without CORS, so they never
  // read the reply; an unknown site is simply not counted.
  if (!SITES.includes(site)) return reply(204, {})
  const raw = event.headers?.['cloudfront-viewer-country'] ?? ''
  // Two letters, or XX when CloudFront can't tell (it sends nothing then).
  const country = /^[A-Z]{2}$/.test(raw) ? raw : 'XX'
  await Promise.all([
    increment(`${site}#total`),
    increment(`${site}#day#${isoDate(new Date())}`),
    increment(`${site}#country#${country}`),
  ])
  return reply(204, {})
}

// Item keys are <site>#total, <site>#day#<date> and <site>#country#<code>.
// The first counts, from before there were several sites, have no site part:
// those are the homepage's.
function parseKey(pk) {
  const [first, ...rest] = pk.split('#')
  return SITES.includes(first) ? { site: first, rest } : { site: 'home', rest: [first, ...rest] }
}

async function stats() {
  // The table holds one item per site per day and per country, so a scan
  // stays small.
  const items = []
  let start
  do {
    const res = await db.send(new ScanCommand({ TableName: TABLE, ExclusiveStartKey: start }))
    items.push(...(res.Items ?? []))
    start = res.LastEvaluatedKey
  } while (start)

  const today = new Date()
  const days = []
  for (let i = DAYS_SHOWN - 1; i >= 0; i--) {
    days.push(
      isoDate(
        new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i)),
      ),
    )
  }

  const bySite = new Map(
    SITES.map((id) => [id, { total: 0, byDay: new Map(), byCountry: new Map() }]),
  )
  for (const item of items) {
    const n = Number(item.n?.N ?? 0)
    const { site, rest } = parseKey(item.pk.S)
    const s = bySite.get(site)
    const [kind, key] = rest
    // Adds, so the old keys and the new ones for the homepage both count.
    if (kind === 'total') s.total += n
    else if (kind === 'day') s.byDay.set(key, (s.byDay.get(key) ?? 0) + n)
    else if (kind === 'country') s.byCountry.set(key, (s.byCountry.get(key) ?? 0) + n)
  }

  const sites = SITES.map((id) => {
    const s = bySite.get(id)
    const daily = days.map((date) => ({ date, visits: s.byDay.get(date) ?? 0 }))
    const countries = [...s.byCountry]
      .map(([code, visits]) => ({ code, visits }))
      .sort((a, b) => b.visits - a.visits)
    return {
      id,
      total: s.total,
      last30Days: daily.reduce((sum, d) => sum + d.visits, 0),
      daily,
      countries,
    }
  })

  return reply(200, { updatedAt: today.toISOString(), sites }, 'public, max-age=300')
}

export async function handler(event) {
  const method = event.requestContext?.http?.method
  const path = event.rawPath ?? ''
  try {
    // A GET, so CloudFront needs no body hash to sign it; never cached.
    if (method === 'GET' && path === '/api/hit') return await hit(event)
    if (method === 'GET' && path === '/api/visits') return await stats()
    return reply(404, { error: 'Not found.' })
  } catch (err) {
    console.error(err)
    return reply(500, { error: 'Something went wrong.' })
  }
}

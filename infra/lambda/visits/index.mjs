// Visit counter. CloudFront sends two routes here (a Lambda function URL):
//
//   GET /api/hit      the browser sends one per visit; adds 1 to the all-time,
//                     today's and the visitor's country's counters
//   GET /api/visits   the totals the homepage shows (CloudFront caches it)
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
  const raw = event.headers?.['cloudfront-viewer-country'] ?? ''
  // Two letters, or XX when CloudFront can't tell (it sends nothing then).
  const country = /^[A-Z]{2}$/.test(raw) ? raw : 'XX'
  await Promise.all([
    increment('total'),
    increment(`day#${isoDate(new Date())}`),
    increment(`country#${country}`),
  ])
  return reply(204, {})
}

async function stats() {
  // The table holds one item per day and per country, so a scan stays small.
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
  const byDay = new Map()
  const countries = []
  let total = 0
  for (const item of items) {
    const pk = item.pk.S
    const n = Number(item.n?.N ?? 0)
    if (pk === 'total') total = n
    else if (pk.startsWith('day#')) byDay.set(pk.slice(4), n)
    else if (pk.startsWith('country#')) countries.push({ code: pk.slice(8), visits: n })
  }
  countries.sort((a, b) => b.visits - a.visits)
  const daily = days.map((date) => ({ date, visits: byDay.get(date) ?? 0 }))

  return reply(
    200,
    {
      updatedAt: today.toISOString(),
      total,
      last30Days: daily.reduce((sum, d) => sum + d.visits, 0),
      daily,
      countries,
    },
    'public, max-age=300',
  )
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

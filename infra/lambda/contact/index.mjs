// Contact form handler. CloudFront sends POST /api/contact here (a Lambda
// function URL). It checks the fields and emails them to the site's own
// address with SES. Same rules as the old Next.js server action.
//
// The AWS SDK v3 comes with the Lambda Node.js runtime, so this file has no
// dependencies and needs no bundling.
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'

const FROM = process.env.SES_FROM_ADDRESS
const client = new SESv2Client({ region: process.env.SES_REGION ?? process.env.AWS_REGION })

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
})

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const field = (data, key) => (typeof data[key] === 'string' ? data[key].trim() : '')

export async function handler(event) {
  if (event.requestContext?.http?.method !== 'POST') {
    return reply(405, { error: 'Method not allowed.' })
  }

  let data
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString('utf8') : event.body
    data = JSON.parse(raw ?? '')
  } catch {
    return reply(400, { error: 'Invalid request.' })
  }
  if (!data || typeof data !== 'object') return reply(400, { error: 'Invalid request.' })

  const name = field(data, 'name')
  const email = field(data, 'email')
  const message = field(data, 'message')

  if (!name || !email || !message) return reply(400, { error: 'All fields are required.' })
  if (!isValidEmail(email)) return reply(400, { error: 'Please enter a valid email address.' })
  if (name.length > 200 || email.length > 320) return reply(400, { error: 'Name or email is too long.' })
  if (message.length > 2000) return reply(400, { error: 'Message must be under 2 000 characters.' })
  if (!FROM) {
    console.error('SES_FROM_ADDRESS env var is not set')
    return reply(500, { error: 'Server configuration error. Please try again later.' })
  }

  try {
    await client.send(
      new SendEmailCommand({
        FromEmailAddress: FROM,
        Destination: { ToAddresses: [FROM] },
        ReplyToAddresses: [email],
        Content: {
          Simple: {
            Subject: { Data: `Contact form message from ${name}`, Charset: 'UTF-8' },
            Body: { Text: { Data: `Name: ${name}\nEmail: ${email}\n\n${message}`, Charset: 'UTF-8' } },
          },
        },
      }),
    )
    return reply(200, { success: true })
  } catch (err) {
    console.error('SES error:', err)
    return reply(500, { error: 'Failed to send message. Please try again later.' })
  }
}

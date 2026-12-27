'use client'

import { useEffect, useState } from 'react'
import BarList from '@/components/BarList'

// Served by the visits Lambda (infra/lambda/visits), cached for 5 minutes.
// With no answer (local dev) or no visits yet, the section stays hidden.
const VISITS_URL = '/api/visits'
const MAX_COUNTRIES = 6

interface VisitStats {
  updatedAt: string
  total: number
  last30Days: number
  daily: { date: string; visits: number }[]
  countries: { code: string; visits: number }[]
}

const count = new Intl.NumberFormat('en-US')
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })

function countryName(code: string) {
  if (code === 'XX') return 'Unknown'
  try {
    return regionNames.of(code) ?? code
  } catch {
    return code
  }
}

// Two letters to the flag emoji made of the matching regional indicators.
function flag(code: string) {
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX') return '🌐'
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
}

function dayLabel(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function DailyChart({ daily }: { daily: VisitStats['daily'] }) {
  const max = Math.max(...daily.map((d) => d.visits), 0)
  return (
    <figure>
      <div className="flex h-24 items-end gap-0.5" aria-hidden="true">
        {daily.map((d) => (
          // The column spans the full height, so the hover target is bigger than the bar.
          <div
            key={d.date}
            title={`${dayLabel(d.date)}: ${count.format(d.visits)} ${d.visits === 1 ? 'visit' : 'visits'}`}
            className="group flex h-full flex-1 items-end"
          >
            <div
              className="w-full rounded-t bg-sky-500 transition-colors group-hover:bg-sky-400"
              style={{
                height:
                  max > 0 ? `${Math.max((d.visits / max) * 100, d.visits > 0 ? 3 : 1)}%` : '1%',
              }}
            />
          </div>
        ))}
      </div>
      <figcaption className="mt-2 flex justify-between text-xs text-neutral-500">
        <span>{dayLabel(daily[0].date)}</span>
        <span>Visits per day, last 30 days</span>
        <span>{dayLabel(daily[daily.length - 1].date)}</span>
      </figcaption>
      <table className="sr-only">
        <caption>Visits per day, last 30 days</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Visits</th>
          </tr>
        </thead>
        <tbody>
          {daily.map((d) => (
            <tr key={d.date}>
              <th scope="row">{dayLabel(d.date)}</th>
              <td>{d.visits}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

export default function Visits() {
  const [data, setData] = useState<VisitStats | null>(null)

  useEffect(() => {
    fetch(VISITS_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: VisitStats | null) => setData(json))
      .catch(() => setData(null))
  }, [])

  if (!data || data.total === 0) return null

  // Fold everything past the top rows into "Other", so the list stays short.
  const top = data.countries.slice(0, MAX_COUNTRIES - 1)
  const rest = data.countries.slice(MAX_COUNTRIES - 1)
  const items = [
    ...top.map((c) => ({
      key: c.code,
      label: `${flag(c.code)} ${countryName(c.code)}`,
      value: c.visits,
    })),
    ...(rest.length > 1
      ? [
          {
            key: 'other',
            label: `Other (${rest.length} countries)`,
            value: rest.reduce((sum, c) => sum + c.visits, 0),
          },
        ]
      : rest.map((c) => ({
          key: c.code,
          label: `${flag(c.code)} ${countryName(c.code)}`,
          value: c.visits,
        }))),
  ]

  return (
    <section id="visitors" className="border-t border-neutral-800 py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <h2 className="mb-4 text-3xl font-bold tracking-tight text-white">Visitors</h2>
        <p className="mb-10 text-neutral-400">
          How many people have stopped by, and from where. No cookies or tracking — just a count.
        </p>

        <div className="grid gap-10 md:grid-cols-[1fr_2fr]">
          <dl className="space-y-6">
            <div>
              <dt className="text-sm text-neutral-400">Last 30 days</dt>
              <dd className="text-5xl font-bold tracking-tight text-white tabular-nums">
                {count.format(data.last30Days)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-neutral-400">All time</dt>
              <dd className="text-2xl font-semibold text-neutral-200 tabular-nums">
                {count.format(data.total)}
              </dd>
            </div>
            <p className="text-xs text-neutral-500">
              One visit per browser session. Updates every few minutes.
            </p>
          </dl>

          <div className="space-y-10">
            <DailyChart daily={data.daily} />
            <div>
              <h3 className="mb-4 text-sm font-medium text-neutral-400">Where visitors are from</h3>
              <BarList
                items={items}
                caption="Visits by country, all time"
                labelHeader="Country"
                valueHeader="Visits"
                format={(v) => count.format(v)}
                total={data.total}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

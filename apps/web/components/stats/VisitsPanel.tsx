import BarList from '@/components/BarList'
import type { SiteVisits } from './types'

const MAX_COUNTRIES = 6

export const count = new Intl.NumberFormat('en-US')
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

/** Adds several sites' visits into one, for "All sites". */
export function combineVisits(list: SiteVisits[]): SiteVisits {
  const byCountry = new Map<string, number>()
  for (const s of list) {
    for (const c of s.countries) byCountry.set(c.code, (byCountry.get(c.code) ?? 0) + c.visits)
  }
  return {
    id: 'all',
    total: list.reduce((sum, s) => sum + s.total, 0),
    last30Days: list.reduce((sum, s) => sum + s.last30Days, 0),
    // Every site's list covers the same 30 days, in the same order (a site
    // missing from the answer has none).
    daily: (list.find((s) => s.daily.length > 0)?.daily ?? []).map((d, i) => ({
      date: d.date,
      visits: list.reduce((sum, s) => sum + (s.daily[i]?.visits ?? 0), 0),
    })),
    countries: [...byCountry]
      .map(([code, visits]) => ({ code, visits }))
      .sort((a, b) => b.visits - a.visits),
  }
}

function DailyChart({ daily }: { daily: SiteVisits['daily'] }) {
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

export default function VisitsPanel({ visits }: { visits: SiteVisits }) {
  // Fold everything past the top rows into "Other", so the list stays short.
  const country = (c: { code: string; visits: number }) => ({
    key: c.code,
    label: `${flag(c.code)} ${countryName(c.code)}`,
    value: c.visits,
  })
  const top = visits.countries.slice(0, MAX_COUNTRIES - 1)
  const rest = visits.countries.slice(MAX_COUNTRIES - 1)
  const items = [
    ...top.map(country),
    ...(rest.length > 1
      ? [
          {
            key: 'other',
            label: `Other (${rest.length} countries)`,
            value: rest.reduce((sum, c) => sum + c.visits, 0),
          },
        ]
      : rest.map(country)),
  ]

  return (
    <div className="grid gap-10 md:grid-cols-[1fr_2fr]">
      <dl className="space-y-6">
        <div>
          <dt className="text-sm text-neutral-400">Visits, last 30 days</dt>
          <dd className="text-5xl font-bold tracking-tight text-white tabular-nums">
            {count.format(visits.last30Days)}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-neutral-400">All time</dt>
          <dd className="text-2xl font-semibold text-neutral-200 tabular-nums">
            {count.format(visits.total)}
          </dd>
        </div>
      </dl>

      {visits.total === 0 ? (
        <p className="text-sm text-neutral-500">No visits counted yet.</p>
      ) : (
        <div className="space-y-10">
          <DailyChart daily={visits.daily} />
          <div>
            <h3 className="mb-4 text-sm font-medium text-neutral-400">Where visitors are from</h3>
            <BarList
              items={items}
              caption="Visits by country, all time"
              labelHeader="Country"
              valueHeader="Visits"
              format={(v) => count.format(v)}
              total={visits.total}
            />
          </div>
        </div>
      )}
    </div>
  )
}

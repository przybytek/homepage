'use client'

import { useEffect, useState } from 'react'
import { sites } from '@/data/sites'
import CostsPanel, { costsFor, moneyFormat } from './CostsPanel'
import VisitsPanel, { combineVisits, count } from './VisitsPanel'
import {
  ALL,
  SHARED,
  type CostSnapshot,
  type Selection,
  type SiteVisits,
  type VisitsResponse,
} from './types'

// Visits come from the visits Lambda (cached for 5 minutes); costs from the
// file the costs Lambda writes once a day. Neither exists in local dev.
const VISITS_URL = '/api/visits'
const COSTS_URL = '/data/aws-costs.json'

function getJson<T>(url: string): Promise<T | null> {
  return fetch(url)
    .then((res) => (res.ok ? (res.json() as Promise<T>) : null))
    .catch(() => null)
}

const emptyVisits = (id: string): SiteVisits => ({
  id,
  total: 0,
  last30Days: 0,
  daily: [],
  countries: [],
})

export default function Stats() {
  const [visits, setVisits] = useState<SiteVisits[] | null>(null)
  const [costs, setCosts] = useState<CostSnapshot | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [selection, setSelection] = useState<Selection>(ALL)

  useEffect(() => {
    Promise.all([getJson<VisitsResponse>(VISITS_URL), getJson<CostSnapshot>(COSTS_URL)]).then(
      ([v, c]) => {
        setVisits(Array.isArray(v?.sites) ? v.sites : null)
        setCosts(c)
        setLoaded(true)
      },
    )
  }, [])

  if (!loaded) return <p className="text-sm text-neutral-500">Loading…</p>
  if (!visits && !costs) {
    return <p className="text-sm text-neutral-500">The numbers aren&apos;t available right now.</p>
  }

  const visitsOf = (id: string) => visits?.find((s) => s.id === id) ?? emptyVisits(id)
  const selectedVisits =
    selection === ALL ? combineVisits(sites.map((s) => visitsOf(s.id))) : visitsOf(selection)
  const money = costs ? moneyFormat(costs.currency) : null
  const cost = (id: Selection, month: 'monthToDate' | 'lastMonth') =>
    costs && money ? money.format(costsFor(costs[month], id).total) : '—'
  const selectedName =
    selection === ALL ? 'All sites' : (sites.find((s) => s.id === selection)?.name ?? selection)
  const tabs = [{ id: ALL, name: 'All sites' }, ...sites]
  const cell = 'py-2.5 pl-4 text-right tabular-nums'

  return (
    <div className="space-y-16">
      {/* Every site at a glance */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <caption className="sr-only">Visits and AWS costs by site</caption>
          <thead>
            <tr className="border-b border-neutral-800 text-xs text-neutral-500">
              <th scope="col" className="py-2 text-left font-medium">
                Site
              </th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">
                Visits, 30 days
              </th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">
                Visits, all time
              </th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">
                AWS, this month
              </th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">
                AWS, last month
              </th>
            </tr>
          </thead>
          <tbody className="text-neutral-300">
            {sites.map((s) => {
              const v = visitsOf(s.id)
              return (
                <tr key={s.id} className="border-b border-neutral-900">
                  <th scope="row" className="py-2.5 text-left font-normal">
                    <button
                      type="button"
                      onClick={() => setSelection(s.id)}
                      className="text-neutral-200 underline-offset-4 hover:text-white hover:underline"
                    >
                      {s.name}
                    </button>
                  </th>
                  <td className={cell}>{visits ? count.format(v.last30Days) : '—'}</td>
                  <td className={cell}>{visits ? count.format(v.total) : '—'}</td>
                  <td className={cell}>{cost(s.id, 'monthToDate')}</td>
                  <td className={cell}>{cost(s.id, 'lastMonth')}</td>
                </tr>
              )
            })}
            <tr className="border-b border-neutral-900 text-neutral-400">
              <th scope="row" className="py-2.5 text-left font-normal">
                Shared AWS costs
              </th>
              <td className={cell}>—</td>
              <td className={cell}>—</td>
              <td className={cell}>{cost(SHARED, 'monthToDate')}</td>
              <td className={cell}>{cost(SHARED, 'lastMonth')}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="font-semibold text-white">
              <th scope="row" className="py-2.5 text-left">
                Total
              </th>
              <td className={cell}>
                {visits
                  ? count.format(sites.reduce((n, s) => n + visitsOf(s.id).last30Days, 0))
                  : '—'}
              </td>
              <td className={cell}>
                {visits ? count.format(sites.reduce((n, s) => n + visitsOf(s.id).total, 0)) : '—'}
              </td>
              <td className={cell}>{cost(ALL, 'monthToDate')}</td>
              <td className={cell}>{cost(ALL, 'lastMonth')}</td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-3 text-xs text-neutral-500">
          Shared costs belong to no one site: tax, the AWS account&apos;s own tooling, and anything
          not yet split out by site.
        </p>
      </div>

      {/* One site, or all of them, in detail */}
      <div>
        <div className="mb-10 flex flex-wrap gap-2" role="group" aria-label="Site to show">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelection(t.id)}
              aria-pressed={selection === t.id}
              className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
                selection === t.id
                  ? 'border-neutral-500 bg-neutral-800 text-white'
                  : 'border-neutral-800 text-neutral-400 hover:text-white'
              }`}
            >
              {t.name}
            </button>
          ))}
        </div>

        <section aria-labelledby="visits-heading" className="mb-16">
          <h2 id="visits-heading" className="mb-6 text-2xl font-bold tracking-tight text-white">
            Visitors · {selectedName}
          </h2>
          {visits ? (
            <VisitsPanel visits={selectedVisits} />
          ) : (
            <p className="text-sm text-neutral-500">
              Visit counts aren&apos;t available right now.
            </p>
          )}
          <p className="mt-6 text-xs text-neutral-500">
            One visit per browser session. No cookies or tracking — just a count. Updates every few
            minutes.
          </p>
        </section>

        <section aria-labelledby="costs-heading">
          <h2 id="costs-heading" className="mb-6 text-2xl font-bold tracking-tight text-white">
            AWS costs · {selectedName}
          </h2>
          {costs ? (
            <CostsPanel costs={costs} selection={selection} />
          ) : (
            <p className="text-sm text-neutral-500">
              Cost figures aren&apos;t available right now.
            </p>
          )}
          {costs && (
            <p className="mt-6 text-xs text-neutral-500">
              From my AWS bill, in USD. {selection === ALL ? 'Includes shared costs. ' : ''}Updated{' '}
              {new Date(costs.updatedAt).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
              .
            </p>
          )}
        </section>
      </div>
    </div>
  )
}

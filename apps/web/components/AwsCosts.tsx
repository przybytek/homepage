'use client'

import { useEffect, useState } from 'react'
import BarList from '@/components/BarList'

// Written once a day by the costs Lambda (infra/lambda/costs). Not part of the
// build, so it is fetched in the browser; with no file (local dev, or before
// the first run) the section stays hidden.
const COSTS_URL = '/data/aws-costs.json'
const MAX_ROWS = 6

interface ServiceCost {
  name: string
  amount: number
}

interface Period {
  start: string | null
  end: string | null
  total: number
  services: ServiceCost[]
}

interface CostSnapshot {
  currency: string
  updatedAt: string
  monthToDate: Period
  lastMonth: Period
}

type View = 'monthToDate' | 'lastMonth'

// Shorten AWS's long names for display; the full name stays in the tooltip.
function shortName(name: string) {
  return name
    .replace(/^Amazon\s+|^AWS\s+/, '')
    .replace(' - Compute', '')
    .replace('Elastic Compute Cloud', 'EC2')
    .replace('Simple Storage Service', 'S3')
    .replace('Relational Database Service', 'RDS')
    .replace('Virtual Private Cloud', 'VPC')
}

function monthLabel(iso: string | null) {
  if (!iso) return ''
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

// Fold everything past the top rows into "Other", so the list stays short.
function rows(services: ServiceCost[]): ServiceCost[] {
  if (services.length <= MAX_ROWS) return services
  const top = services.slice(0, MAX_ROWS - 1)
  const rest = services.slice(MAX_ROWS - 1)
  return [
    ...top,
    { name: `Other (${rest.length} services)`, amount: rest.reduce((sum, s) => sum + s.amount, 0) },
  ]
}

export default function AwsCosts() {
  const [data, setData] = useState<CostSnapshot | null>(null)
  const [view, setView] = useState<View>('monthToDate')

  useEffect(() => {
    fetch(COSTS_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: CostSnapshot | null) => setData(json))
      .catch(() => setData(null))
  }, [])

  if (!data) return null

  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: data.currency })
  const period = data[view]
  const list = rows(period.services)
  const updated = new Date(data.updatedAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  return (
    <section id="aws-costs" className="border-t border-neutral-800 py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <h2 className="mb-4 text-3xl font-bold tracking-tight text-white">What This Costs</h2>
        <p className="mb-10 text-neutral-400">
          Everything I run on AWS — this site and my other apps — from my AWS bill, updated daily.
        </p>

        <div className="grid gap-10 md:grid-cols-[1fr_2fr]">
          {/* Headline numbers */}
          <dl className="space-y-6">
            <div>
              <dt className="text-sm text-neutral-400">
                {monthLabel(data.monthToDate.start)} so far
              </dt>
              <dd className="text-5xl font-bold tracking-tight text-white tabular-nums">
                {money.format(data.monthToDate.total)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-neutral-400">{monthLabel(data.lastMonth.start)}</dt>
              <dd className="text-2xl font-semibold text-neutral-200 tabular-nums">
                {money.format(data.lastMonth.total)}
              </dd>
            </div>
            <p className="text-xs text-neutral-500">Updated {updated}. In USD, as billed.</p>
          </dl>

          {/* Breakdown by service */}
          <div>
            <div className="mb-5 flex gap-2" role="group" aria-label="Month to show">
              {(['monthToDate', 'lastMonth'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  aria-pressed={view === v}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    view === v
                      ? 'border-neutral-500 bg-neutral-800 text-white'
                      : 'border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  {v === 'monthToDate' ? 'This month' : 'Last month'}
                </button>
              ))}
            </div>

            {list.length === 0 ? (
              <p className="text-sm text-neutral-500">No charges yet this month.</p>
            ) : (
              <BarList
                items={list.map((s) => ({
                  key: s.name,
                  label: shortName(s.name),
                  fullLabel: s.name,
                  value: s.amount,
                }))}
                caption={`AWS cost by service, ${monthLabel(period.start)}`}
                labelHeader="Service"
                valueHeader="Cost"
                format={(v) => money.format(v)}
                total={period.total}
              />
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

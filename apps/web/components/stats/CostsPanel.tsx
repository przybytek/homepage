'use client'

import { useState } from 'react'
import BarList from '@/components/BarList'
import { ALL, type CostList, type CostPeriod, type CostSnapshot, type Selection } from './types'

const MAX_ROWS = 6

type View = 'monthToDate' | 'lastMonth'

export function moneyFormat(currency: string) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency })
}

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

export function monthLabel(iso: string | null) {
  if (!iso) return ''
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** One site's costs in a period, or the whole bill for "all". */
export function costsFor(period: CostPeriod, selection: Selection): CostList {
  if (selection === ALL) return period
  return period.sites?.[selection] ?? { total: 0, services: [] }
}

// Fold everything past the top rows into "Other", so the list stays short.
function rows(services: CostList['services']) {
  if (services.length <= MAX_ROWS) return services
  const top = services.slice(0, MAX_ROWS - 1)
  const rest = services.slice(MAX_ROWS - 1)
  return [
    ...top,
    {
      name: `Other (${rest.length} services)`,
      amount: rest.reduce((sum, s) => sum + s.amount, 0),
    },
  ]
}

export default function CostsPanel({
  costs,
  selection,
}: {
  costs: CostSnapshot
  selection: Selection
}) {
  const [view, setView] = useState<View>('monthToDate')
  const money = moneyFormat(costs.currency)
  const period = costs[view]
  const shown = costsFor(period, selection)
  const list = rows(shown.services)

  return (
    <div className="grid gap-10 md:grid-cols-[1fr_2fr]">
      <dl className="space-y-6">
        <div>
          <dt className="text-sm text-neutral-400">{monthLabel(costs.monthToDate.start)} so far</dt>
          <dd className="text-5xl font-bold tracking-tight text-white tabular-nums">
            {money.format(costsFor(costs.monthToDate, selection).total)}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-neutral-400">{monthLabel(costs.lastMonth.start)}</dt>
          <dd className="text-2xl font-semibold text-neutral-200 tabular-nums">
            {money.format(costsFor(costs.lastMonth, selection).total)}
          </dd>
        </div>
      </dl>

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
          <p className="text-sm text-neutral-500">No charges for this month.</p>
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
            total={shown.total}
          />
        )}
      </div>
    </div>
  )
}

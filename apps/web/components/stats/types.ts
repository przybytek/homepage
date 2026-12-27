// The shapes of /api/visits (infra/lambda/visits) and /data/aws-costs.json
// (infra/lambda/costs).

export interface SiteVisits {
  id: string
  total: number
  last30Days: number
  daily: { date: string; visits: number }[]
  countries: { code: string; visits: number }[]
}

export interface VisitsResponse {
  updatedAt: string
  sites: SiteVisits[]
}

export interface ServiceCost {
  name: string
  amount: number
}

export interface CostList {
  total: number
  services: ServiceCost[]
}

export interface CostPeriod extends CostList {
  start: string
  end: string
  /** By site id, plus "shared" for costs no site's stack owns. */
  sites: Record<string, CostList>
}

export interface CostSnapshot {
  currency: string
  updatedAt: string
  monthToDate: CostPeriod
  lastMonth: CostPeriod
}

/** A site id, or "all" for every site together. */
export type Selection = string
export const ALL = 'all'
export const SHARED = 'shared'

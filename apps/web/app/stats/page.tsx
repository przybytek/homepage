import type { Metadata } from 'next'
import Stats from '@/components/stats/Stats'

export const metadata: Metadata = {
  title: 'Stats',
  description: 'Visitors and AWS costs for przybytek.com and the apps it links to.',
}

export default function StatsPage() {
  return (
    <section className="py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <h1 className="mb-4 text-4xl font-bold tracking-tight text-white">Stats</h1>
        <p className="mb-12 text-neutral-400">
          How many people visit this site and the apps it links to, where they&apos;re from, and
          what it all costs to run on AWS.
        </p>
        <Stats />
      </div>
    </section>
  )
}

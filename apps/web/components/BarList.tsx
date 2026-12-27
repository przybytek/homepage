// A ranked list of horizontal bars, one per item, with its value written out.
// It is a real table underneath, so screen readers get the numbers too.

export interface BarItem {
  key: string
  label: string
  /** Full name for the hover tooltip, when the label is shortened. */
  fullLabel?: string
  value: number
}

interface BarListProps {
  items: BarItem[]
  caption: string
  labelHeader: string
  valueHeader: string
  format: (value: number) => string
  /** For the share in the tooltip; defaults to the sum of the items. */
  total?: number
}

export default function BarList({
  items,
  caption,
  labelHeader,
  valueHeader,
  format,
  total,
}: BarListProps) {
  const sum = total ?? items.reduce((acc, item) => acc + item.value, 0)
  const max = Math.max(...items.map((item) => item.value), 0)

  return (
    <table className="w-full table-fixed text-sm">
      <caption className="sr-only">{caption}</caption>
      {/* A fixed layout takes column widths from here (else from the first
          row, which is the hidden header, and the columns come out even). */}
      <colgroup>
        <col className="w-2/5" />
        <col />
        <col className="w-20" />
      </colgroup>
      <thead className="sr-only">
        <tr>
          <th scope="col">{labelHeader}</th>
          <th scope="col">Share</th>
          <th scope="col">{valueHeader}</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const share = sum > 0 ? (item.value / sum) * 100 : 0
          const width = max > 0 ? Math.max((item.value / max) * 100, 1) : 0
          return (
            <tr
              key={item.key}
              title={`${item.fullLabel ?? item.label}: ${format(item.value)} (${share.toFixed(1)}% of total)`}
              className="group"
            >
              <th
                scope="row"
                className="truncate py-1.5 pr-3 text-left font-normal text-neutral-300 group-hover:text-white"
              >
                {item.label}
              </th>
              <td className="py-1.5">
                <div className="h-2.5 w-full">
                  <div
                    className="h-full rounded-r bg-sky-500 transition-colors group-hover:bg-sky-400"
                    style={{ width: `${width}%` }}
                  />
                </div>
                <span className="sr-only">{share.toFixed(1)}%</span>
              </td>
              <td className="py-1.5 pl-3 text-right text-neutral-300 tabular-nums group-hover:text-white">
                {format(item.value)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

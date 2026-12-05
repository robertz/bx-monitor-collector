import { clockTime, plural, span } from '../lib/format'

const H = 22

/** Occurrences per bar: tells a burst that's over from something still happening. */
export default function TrendBars({ values, from, barMs }: { values: number[]; from: number; barMs: number }) {
  const top = Math.max(1, ...values)
  const total = values.reduce((sum, n) => sum + n, 0)
  const withDate = barMs * values.length > 86_400_000
  return (
    <svg
      className="trend"
      viewBox={`0 0 ${values.length * 4} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`${plural(total, 'occurrence')} over the last ${span(barMs * values.length)}`}
    >
      {values.map((n, i) => {
        const height = n === 0 ? 1 : Math.max(2, (n / top) * H)
        return (
          <rect key={i} className={n === 0 ? 'trend-none' : 'trend-some'} x={i * 4} y={H - height} width="3" height={height} rx="1">
            <title>{`${clockTime(from + i * barMs, withDate)}: ${plural(n, 'occurrence')}`}</title>
          </rect>
        )
      })}
    </svg>
  )
}

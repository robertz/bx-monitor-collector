const W = 120
const H = 36
const GAP = 2

/**
 * One bar per span of time on a server's card: how many requests, and at the
 * foot of each bar how many of them failed. A span with nothing keeps a
 * stub, so an idle hour reads as idle and not as missing.
 */
export default function MiniTrend({ values, errors = [], label, dim = false }: { values: number[]; errors?: number[]; label: string; dim?: boolean }) {
  const top = Math.max(1, ...values)
  const slot = W / Math.max(1, values.length)
  const width = Math.max(1, slot - GAP)
  return (
    <svg className={`mini${dim ? ' mini-dim' : ''}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      {values.map((n, i) => {
        const height = n > 0 ? Math.max(2, (n / top) * H) : 1
        const failed = Math.min(n, errors[i] ?? 0)
        const failedHeight = failed > 0 ? Math.max(2, (failed / top) * H) : 0
        const x = i * slot + GAP / 2
        return (
          <g key={i}>
            <rect className={n > 0 ? 'mini-bar' : 'mini-bar mini-none'} x={x} y={H - height} width={width} height={height} rx="1.5" />
            {failedHeight > 0 && <rect className="mini-failed" x={x} y={H - failedHeight} width={width} height={failedHeight} rx="1.5" />}
          </g>
        )
      })}
    </svg>
  )
}

const W = 120
const H = 24

/** A small line of one number per bar, for a server's card: busy, idle or falling off. */
export default function MiniTrend({ values, label, dim = false }: { values: number[]; label: string; dim?: boolean }) {
  const top = Math.max(1, ...values)
  const step = values.length > 1 ? W / (values.length - 1) : W
  const points = values.map((n, i) => `${(i * step).toFixed(1)},${(H - 2 - (n / top) * (H - 4)).toFixed(1)}`)
  return (
    <svg className={`mini${dim ? ' mini-dim' : ''}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <path className="mini-area" d={`M0,${H} L${points.join(' L')} L${W},${H} Z`} />
      <path className="mini-line" d={`M${points.join(' L')}`} />
    </svg>
  )
}

interface Point {
  at: number
  value: number | undefined
}

interface Props {
  label: string
  points: Point[]
  /** The time span drawn, so a server that was down for part of it shows the gap. */
  from: number
  to: number
  /** A gap longer than this between points breaks the line. */
  gapMs: number
  format: (value: number) => string
  /** The top of the scale when the data has a natural one (heap max); otherwise the largest value. */
  ceiling?: number
}

const W = 300
const H = 56
const PAD = 3

export default function Sparkline({ label, points, from, to, gapMs, format, ceiling }: Props) {
  const drawn = points.filter((p): p is { at: number; value: number } => p.value !== undefined && p.at >= from)
  if (!drawn.length) {
    return (
      <figure className="spark">
        <figcaption>
          <span>{label}</span>
          <span className="muted">no data</span>
        </figcaption>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <line className="spark-base" x1="0" x2={W} y1={H - 1} y2={H - 1} />
        </svg>
      </figure>
    )
  }

  const top = Math.max(ceiling ?? 0, ...drawn.map((p) => p.value)) || 1
  const x = (at: number) => ((at - from) / Math.max(1, to - from)) * W
  const y = (value: number) => H - PAD - (value / top) * (H - PAD * 2)

  // one path per unbroken run of points
  const runs: { at: number; value: number }[][] = []
  for (const point of drawn) {
    const run = runs[runs.length - 1]
    if (run && point.at - run[run.length - 1].at <= gapMs) {
      run.push(point)
    } else {
      runs.push([point])
    }
  }
  const last = drawn[drawn.length - 1]
  const peak = Math.max(...drawn.map((p) => p.value))

  return (
    <figure className="spark">
      <figcaption>
        <span>{label}</span>
        <span>
          {format(last.value)} <span className="muted">· peak {format(peak)}</span>
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label} over the last 24 hours: latest ${format(last.value)}, peak ${format(peak)}`}
      >
        <line className="spark-base" x1="0" x2={W} y1={H - 1} y2={H - 1} />
        {runs.map((run) =>
          run.length === 1 ? (
            <circle key={run[0].at} className="spark-dot" cx={x(run[0].at)} cy={y(run[0].value)} r="1.6" />
          ) : (
            <g key={run[0].at}>
              <path
                className="spark-area"
                d={`M${x(run[0].at)},${H - 1} ${run.map((p) => `L${x(p.at).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} L${x(run[run.length - 1].at)},${H - 1} Z`}
              />
              <path className="spark-line" d={run.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} />
            </g>
          ),
        )}
      </svg>
      <div className="spark-axis" aria-hidden="true">
        <span>24 h ago</span>
        <span>now</span>
      </div>
    </figure>
  )
}

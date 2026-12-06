import { useState } from 'react'
import { clockTime } from '../lib/format'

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
  /** "1 h", "24 h": how far back `from` is, for the axis. */
  spanLabel: string
  format: (value: number) => string
  /** The top of the scale when the data has a natural one (heap max); otherwise the largest value. */
  ceiling?: number
  /**
   * Counts are bars, as on a server's card, each as wide as the span it counts;
   * anything measured stays a line. `failed` is the part of each bar to draw
   * in red at its foot, and `tone` "bad" makes the whole bar red.
   */
  bars?: { bucketMs: number; failed?: Point[]; tone?: 'bad' }
  /** Moments to mark with a vertical line (a deploy, a restart); pointing at one reads its label. */
  markers?: { at: number; label: string }[]
}

const W = 300
const H = 56
const PAD = 3

export default function Sparkline({ label, points, from, to, gapMs, spanLabel, format, ceiling, bars, markers = [] }: Props) {
  const [hoverAt, setHoverAt] = useState<number | undefined>(undefined)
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
        <div className="spark-axis" aria-hidden="true">
          <span>{spanLabel} ago</span>
          <span>now</span>
        </div>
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
  const slot = bars ? (bars.bucketMs / Math.max(1, to - from)) * W : 0
  const barWidth = Math.max(0.6, slot - Math.min(1, slot * 0.2))
  const failedAt = new Map((bars?.failed ?? []).map((p) => [p.at, p.value ?? 0]))
  const last = drawn[drawn.length - 1]
  const peak = Math.max(...drawn.map((p) => p.value))

  // the point nearest the pointer, unless the pointer is over a gap
  let hovered: { at: number; value: number } | undefined
  if (hoverAt !== undefined) {
    const nearest = drawn.reduce((best, p) => (Math.abs(p.at - hoverAt) < Math.abs(best.at - hoverAt) ? p : best))
    if (Math.abs(nearest.at - hoverAt) <= gapMs) hovered = nearest
  }

  // a marker wins over the value beside it while the pointer is within a few pixels of its line
  const marked = markers.filter((m) => m.at >= from && m.at <= to)
  const reach = (to - from) * 0.012
  const pointed =
    hoverAt === undefined
      ? undefined
      : marked.reduce<{ at: number; label: string } | undefined>(
          (best, m) => (Math.abs(m.at - hoverAt) <= reach && (!best || Math.abs(m.at - hoverAt) < Math.abs(best.at - hoverAt)) ? m : best),
          undefined,
        )

  function track(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width > 0) setHoverAt(from + ((event.clientX - box.left) / box.width) * (to - from))
  }

  return (
    <figure className="spark">
      <figcaption>
        <span>{label}</span>
        {pointed ? (
          <span>
            {pointed.label} <span className="muted">· {clockTime(pointed.at, to - from > 86_400_000)}</span>
          </span>
        ) : hovered ? (
          <span>
            {format(hovered.value)} <span className="muted">· {clockTime(hovered.at, to - from > 86_400_000)}</span>
          </span>
        ) : (
          <span>
            {format(last.value)} <span className="muted">· peak {format(peak)}</span>
          </span>
        )}
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label} over the last ${spanLabel}: latest ${format(last.value)}, peak ${format(peak)}${marked.length ? `; marked: ${marked.map((m) => m.label).join(', ')}` : ''}`}
        onPointerMove={track}
        onPointerDown={track}
        onPointerLeave={() => setHoverAt(undefined)}
      >
        <line className="spark-base" x1="0" x2={W} y1={H - 1} y2={H - 1} />
        {bars
          ? drawn.map((p) => {
              const height = p.value > 0 ? Math.max(1.5, (p.value / top) * (H - PAD)) : 0
              const failed = Math.min(p.value, failedAt.get(p.at) ?? 0)
              const failedHeight = failed > 0 ? Math.max(1.5, (failed / top) * (H - PAD)) : 0
              return (
                <g key={p.at}>
                  {height > 0 && (
                    <rect
                      className={bars.tone === 'bad' ? 'spark-bar spark-bar-bad' : 'spark-bar'}
                      x={x(p.at)}
                      y={H - 1 - height}
                      width={barWidth}
                      height={height}
                      rx="1"
                    />
                  )}
                  {failedHeight > 0 && (
                    <rect className="spark-bar spark-bar-bad" x={x(p.at)} y={H - 1 - failedHeight} width={barWidth} height={failedHeight} rx="1" />
                  )}
                </g>
              )
            })
          : runs.map((run) =>
              run.length === 1 ? (
                <line key={run[0].at} className="spark-dot" x1={x(run[0].at)} x2={x(run[0].at)} y1={y(run[0].value)} y2={H - 1} />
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
        {marked.map((m) => (
          <line key={`${m.at}-${m.label}`} className="spark-marker" x1={x(m.at)} x2={x(m.at)} y1="0" y2={H}>
            <title>{`${m.label}, ${clockTime(m.at, to - from > 86_400_000)}`}</title>
          </line>
        ))}
        {hovered && !pointed && (
          <line className="spark-cursor" x1={x(hovered.at) + (bars ? barWidth / 2 : 0)} x2={x(hovered.at) + (bars ? barWidth / 2 : 0)} y1="0" y2={H} />
        )}
      </svg>
      <div className="spark-axis" aria-hidden="true">
        <span>{spanLabel} ago</span>
        <span>now</span>
      </div>
    </figure>
  )
}

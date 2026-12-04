import { clockTime } from '../lib/format'

interface Props {
  label: string
  from: number
  to: number
  bucketMs: number
  /** Bucket start times that have heartbeats at all. */
  reported: Set<number>
  /** Bucket start times where this check was not ok. */
  trouble: Map<number, 'degraded' | 'down'>
}

/** One cell per bucket: ok, degraded, down, or blank where no heartbeat arrived. */
export default function StatusStrip({ label, from, to, bucketMs, reported, trouble }: Props) {
  const first = from - (from % bucketMs)
  const cells: { at: number; status: string }[] = []
  for (let at = first; at < to; at += bucketMs) {
    cells.push({ at, status: trouble.get(at) ?? (reported.has(at) ? 'ok' : 'none') })
  }
  const bad = cells.filter((c) => c.status === 'degraded' || c.status === 'down').length
  const known = cells.filter((c) => c.status !== 'none').length
  return (
    <svg
      className="strip"
      viewBox={`0 0 ${cells.length} 10`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`${label}: not ok in ${bad} of ${known} intervals with data`}
    >
      {cells.map((cell, i) => (
        <rect key={cell.at} className={`strip-${cell.status}`} x={i} y="0" width="1.02" height="10">
          <title>{`${clockTime(cell.at)}: ${cell.status === 'none' ? 'no heartbeat' : cell.status}`}</title>
        </rect>
      ))}
    </svg>
  )
}

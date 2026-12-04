import { bytes } from '../lib/format'

/** `last` marks numbers from a server that has since gone quiet: what it last said, not what is true now. */
export default function HeapBar({ used, max, last = false }: { used?: number; max?: number; last?: boolean }) {
  if (used === undefined || max === undefined || max <= 0) {
    return <div className="heap heap-empty">Heap: no data</div>
  }
  const fraction = Math.min(1, Math.max(0, used / max))
  const percent = Math.round(fraction * 100)
  const tone = last ? 'last' : fraction >= 0.9 ? 'high' : fraction >= 0.75 ? 'warm' : 'fine'
  return (
    <div className="heap">
      <div className="heap-label">
        <span>{last ? 'Heap, last reported' : 'Heap'}</span>
        <span>
          {bytes(used)} / {bytes(max)} <span className="muted">({percent}%)</span>
        </span>
      </div>
      <svg
        className="heap-track"
        viewBox="0 0 100 4"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Heap ${percent}% used${last ? ' when last reported' : ''}`}
      >
        <rect className="heap-rail" width="100" height="4" rx="2" />
        <rect className={`heap-fill heap-${tone}`} width={Math.max(fraction * 100, 1)} height="4" rx="2" />
      </svg>
    </div>
  )
}

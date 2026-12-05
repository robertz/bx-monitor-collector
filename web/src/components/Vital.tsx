type Tone = 'fine' | 'warm' | 'high'

function toneOf(fraction: number): Tone {
  return fraction >= 0.9 ? 'high' : fraction >= 0.75 ? 'warm' : 'fine'
}

/** One large number with its name; `fraction` adds the meter along its foot, amber from 75% and red from 90%. */
export default function Vital({ label, value, detail, fraction, tone }: { label: string; value: string; detail?: string; fraction?: number; tone?: Tone }) {
  const meter = fraction === undefined ? undefined : Math.min(1, Math.max(0, fraction))
  const shade = tone ?? (meter === undefined ? undefined : toneOf(meter))
  return (
    <div className={`vital${shade ? ` vital-${shade}` : ''}`}>
      <dt>{label}</dt>
      <dd>
        <span className="vital-value">{value}</span>
        {detail && <span className="vital-detail">{detail}</span>}
      </dd>
      {meter !== undefined && (
        <span className="vital-meter" aria-hidden="true">
          <span style={{ width: `${Math.max(meter * 100, 2)}%` }} />
        </span>
      )}
    </div>
  )
}

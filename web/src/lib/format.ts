/** "12 s ago", "4 min ago", "3 h ago", "2 d ago". */
export function ago(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `${seconds} s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours} h ago`
  return `${Math.floor(hours / 24)} d ago`
}

/** "45s", "12m", "3h 20m", "5d 4h". */
export function duration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ${minutes % 60}m`
  return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

export function bytes(value: number): string {
  if (value >= 1073741824) return `${(value / 1073741824).toFixed(value >= 10737418240 ? 0 : 1)} GB`
  if (value >= 1048576) return `${Math.round(value / 1048576)} MB`
  if (value >= 1024) return `${Math.round(value / 1024)} KB`
  return `${value} B`
}

export function count(value: number): string {
  return value.toLocaleString()
}

export function millis(value: number): string {
  return value >= 1000 ? `${(value / 1000).toFixed(1)} s` : `${Math.round(value)} ms`
}

export function dateTime(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
}

export function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`
}

/** A time within the last day or so: "8:14 PM"; with the date when it's older. */
export function clockTime(epochMs: number, withDate = false): string {
  return new Date(epochMs).toLocaleString(undefined, withDate ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { timeStyle: 'short' })
}

/** 3600000 → "1 h", 300000 → "5 min", 86400000 → "24 h", 604800000 → "7 d". */
export function span(ms: number): string {
  if (ms >= 172_800_000) return `${Math.round(ms / 86_400_000)} d`
  if (ms >= 3_600_000) return `${Math.round(ms / 3_600_000)} h`
  return `${Math.round(ms / 60_000)} min`
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${count(n)} ${n === 1 ? one : many}`
}

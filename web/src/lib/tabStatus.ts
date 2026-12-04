import { useEffect } from 'react'
import type { Server } from '../api/types'

const COLORS = { bad: '#ef5a50', warn: '#e5a422', ok: '#34d399', idle: '#8b93a1' }

function icon(color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#111418"/><path d="M5 17h5l3-8 5 14 3-6h6" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/**
 * Puts the worst of what the servers are doing in the tab's title and icon,
 * so a pinned or background tab still says when something needs a look,
 * including that the collector itself has stopped answering.
 */
export function useTabStatus(servers: Server[] | undefined, unreachable: boolean) {
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    const original = link?.href
    return () => {
      document.title = 'bx-monitor'
      if (link && original) link.href = original
    }
  }, [])

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    // the last answer says nothing about now: a tab that kept showing it would hide the outage
    if (unreachable) {
      document.title = 'collector unreachable · bx-monitor'
      if (link) link.href = icon(COLORS.bad)
      return
    }
    if (!servers) return
    const online = servers.filter((s) => s.state === 'online')
    const tally = [
      [servers.filter((s) => s.state === 'lost').length, 'lost'],
      [online.filter((s) => s.reportedStatus === 'down').length, 'down'],
      [servers.filter((s) => s.state === 'stale').length, 'stale'],
      [online.filter((s) => s.reportedStatus === 'degraded').length, 'degraded'],
    ] as const
    const [lost, down, stale, degraded] = tally.map(([n]) => n)
    const parts = tally.filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}`)
    document.title = parts.length ? `${parts.join(', ')} · bx-monitor` : 'bx-monitor'

    const color = lost || down ? COLORS.bad : stale || degraded ? COLORS.warn : online.length ? COLORS.ok : COLORS.idle
    if (link) link.href = icon(color)
  }, [servers, unreachable])
}

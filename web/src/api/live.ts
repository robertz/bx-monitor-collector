import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'

/**
 * The collector's change stream (/api/ui/stream): it says what changed, and the
 * page fetches that again. Without it the page polls every 10 seconds; with it
 * the poll is only there for whatever the stream never mentions.
 */
const POLL_MS = 10_000
const LIVE_POLL_MS = 60_000
/** The collector sends something at least every 20 seconds: this long with nothing and the stream is dead. */
const SILENT_MS = 45_000
const RETRY_MS = 15_000
const TOPICS = ['servers', 'errors', 'keys']

let live = false
const watchers = new Set<() => void>()

function setLive(next: boolean) {
  if (live === next) return
  live = next
  for (const watcher of watchers) watcher()
}

function subscribe(watcher: () => void) {
  watchers.add(watcher)
  return () => {
    watchers.delete(watcher)
  }
}

export function useLive(): boolean {
  return useSyncExternalStore(subscribe, () => live)
}

export function usePollMs(): number {
  return useLive() ? LIVE_POLL_MS : POLL_MS
}

/** Holds the stream open while the page is logged in and on screen. */
export function useLiveUpdates(enabled: boolean) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return

    let source: EventSource | undefined
    let heardAt = 0
    let retry: ReturnType<typeof setTimeout> | undefined

    function refetch(topics: string[]) {
      for (const topic of topics) {
        if (TOPICS.includes(topic)) void queryClient.invalidateQueries({ queryKey: [topic] })
      }
    }

    function close() {
      clearTimeout(retry)
      source?.close()
      source = undefined
      setLive(false)
    }

    function open() {
      close()
      if (document.visibilityState === 'hidden') return
      const stream = new EventSource('/api/ui/stream')
      source = stream
      stream.addEventListener('ping', () => {
        heardAt = Date.now()
        if (!live) {
          setLive(true)
          // whatever changed while there was no stream
          refetch(TOPICS)
        }
      })
      stream.addEventListener('change', (event) => {
        heardAt = Date.now()
        refetch(String((event as MessageEvent).data).split(','))
      })
      stream.onerror = () => {
        setLive(false)
        // the browser reconnects by itself unless the collector refused the stream outright
        if (stream.readyState === EventSource.CLOSED && source === stream) {
          retry = setTimeout(open, RETRY_MS)
        }
      }
    }

    function onVisibility() {
      if (document.visibilityState === 'hidden') close()
      else if (!source) open()
    }

    const watchdog = setInterval(() => {
      if (source && live && Date.now() - heardAt > SILENT_MS) open()
    }, 5000)

    document.addEventListener('visibilitychange', onVisibility)
    open()
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      clearInterval(watchdog)
      close()
    }
  }, [enabled, queryClient])
}

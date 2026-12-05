import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useLive } from '../api/live'
import { ago } from '../lib/format'

/** Without the stream a poll is every 10 seconds: past two of them with nothing new, what's on screen is old. */
const LATE_MS = 25_000

interface Reading {
  updatedAt: number
  failing: boolean
  at: number
}

/** When the page last heard from the collector, so a dashboard that has stopped updating says so. */
export default function Freshness() {
  const queryClient = useQueryClient()
  const [reading, setReading] = useState<Reading | undefined>(undefined)
  const live = useLive()

  useEffect(() => {
    function read() {
      const polled = queryClient
        .getQueryCache()
        .findAll({ type: 'active' })
        .filter((query) => query.queryKey[0] !== 'session')
      setReading({
        updatedAt: Math.max(0, ...polled.map((query) => query.state.dataUpdatedAt)),
        failing: polled.some((query) => query.state.status === 'error' || query.state.fetchFailureCount > 0),
        at: Date.now(),
      })
    }
    read()
    const timer = setInterval(read, 1000)
    // and as soon as an answer arrives, without waiting for the next second
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'success') read()
    })
    return () => {
      clearInterval(timer)
      unsubscribe()
    }
  }, [queryClient])

  if (!reading || reading.updatedAt === 0) return null
  const age = reading.at - reading.updatedAt
  // with the stream up, nothing new means nothing changed: only a failed fetch is trouble
  const late = reading.failing || (!live && age > LATE_MS)
  return (
    <span
      className={`freshness${late ? ' freshness-late' : ''}`}
      role="status"
      title={live ? 'Live: the collector says when something changes' : 'Checking every 10 seconds'}
    >
      <span className="freshness-dot" aria-hidden="true" />
      {late ? `Not updating: last data ${ago(age)}` : `Updated ${ago(age)}`}
    </span>
  )
}

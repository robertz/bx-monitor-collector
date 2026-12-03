import { useEffect, useState } from 'react'

/**
 * The collector's time, carried forward between polls. "Last seen 12 s ago" is
 * measured against the collector's clock (the `now` in each response), never
 * this browser's, which may be minutes off; the browser only counts the
 * seconds since the response arrived.
 */
export function useCollectorNow(serverNow: number | undefined, receivedAt: number): number {
  const [clientNow, setClientNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setClientNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  if (serverNow === undefined) return clientNow
  return serverNow + Math.max(0, clientNow - receivedAt)
}

import { useEffect, useState } from 'react'

/** Seconds until `until`, updated every second; null when there is no deadline. */
export function useCountdown(until: Date | null): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!until) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [until])
  return until ? Math.max(0, Math.round((until.getTime() - now) / 1000)) : null
}

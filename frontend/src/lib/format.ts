/** Seconds as m:ss, e.g. 75 → "1:15". */
export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return `${m}:${s}`
}

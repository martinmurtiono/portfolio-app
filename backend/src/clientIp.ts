/**
 * The visitor's IP. Each trusted proxy appends the address it got the request from to X-Forwarded-For, so with
 * `hops` proxies the visitor is the hops-th entry from the end. Anything further left was sent by the client
 * and can't be trusted.
 */
export function clientIp(forwardedFor: string | undefined, remoteAddress: string | undefined, hops: number): string {
  const entries = (forwardedFor ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (hops > 0 && entries.length) return entries[Math.max(0, entries.length - hops)]
  return remoteAddress ?? 'unknown'
}

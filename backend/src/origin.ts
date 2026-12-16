import type { Context } from 'hono'

/**
 * The request came from the site's own pages: its Origin's host name matches the Host it was sent to (ports
 * aside: proxies may drop them). Guards state-changing requests against other sites (CSRF), on top of the
 * cookies' SameSite.
 */
export function sameOrigin(c: Context): boolean {
  const origin = c.req.header('origin')
  const host = c.req.header('host')
  if (!origin || !host) return false
  try {
    return new URL(origin).hostname === new URL(`http://${host}`).hostname
  } catch {
    return false
  }
}

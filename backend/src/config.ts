/** Settings from the environment, read once at startup. Fails fast on bad values. */

function str(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback
}

function int(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer, got "${raw}"`)
  return n
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase()
  if (!raw) return fallback
  return ['1', 'true', 'yes', 'on'].includes(raw)
}

export const config = {
  port: int('PORT', 3000),
  /**
   * The emulator orchestrator (../../emulator-orchestrator), which runs the phones for the live demos. Only the
   * backend talks to it: browsers see /api/emulator/… and never its address, API or session ids.
   */
  orchestratorUrl: str('ORCHESTRATOR_URL', 'http://localhost:8090').replace(/\/+$/, ''),
  /**
   * Reverse proxies in front of the backend that append to X-Forwarded-For, so the visitor's own IP can be found:
   * 1 for the frontend's nginx (or the Vite dev server); one more for each proxy in front of that, such as
   * Nginx Proxy Manager.
   */
  trustedProxyHops: int('TRUSTED_PROXY_HOPS', 1),
  /** Marks the emulator session cookie Secure: set this once the site is served over HTTPS. */
  secureCookies: bool('SECURE_COOKIES', false),
}

export type Config = typeof config

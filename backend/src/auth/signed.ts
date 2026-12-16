import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Tamper-proof cookie values: base64url(JSON) + "." + HMAC-SHA256 over it. The browser can read the payload but
 * not change it. Every payload carries an expiry (`exp`, ms since epoch) that is checked on the way back in.
 */

export function sign(payload: Record<string, unknown> & { exp: number }, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${mac(body, secret)}`
}

export function verify<T extends { exp: number }>(value: string | undefined, secret: string, now = Date.now()): T | null {
  if (!value) return null
  const dot = value.lastIndexOf('.')
  if (dot <= 0) return null
  const body = value.slice(0, dot)
  const given = Buffer.from(value.slice(dot + 1))
  const expected = Buffer.from(mac(body, secret))
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as T
    return typeof payload.exp === 'number' && payload.exp > now ? payload : null
  } catch {
    return null
  }
}

function mac(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('base64url')
}

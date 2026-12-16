import { createHmac } from 'node:crypto'
import type { ChatStore } from './store.ts'

/**
 * How many questions each visitor may ask a day.
 *
 * Anonymous visitors are counted twice, per browser (a random id in a cookie) and per IP, and stopped when
 * either is used up, so clearing cookies or opening a private window doesn't reset the limit. IPs are stored only
 * as an HMAC with the server's secret. Visitors signed in with LinkedIn are counted per LinkedIn account instead,
 * with a higher limit. A site-wide daily cap bounds the total.
 *
 * Every question counts, off-topic ones too; a question that fails on our side (the LLM is down) is given back.
 * With `unlimited` (CHAT_UNLIMITED, for QA) nobody is limited and nothing is counted.
 */

export type Asker = { visitorId?: string; ip: string; userId?: string }
export type QuotaStatus = { limit: number; remaining: number; resetsAt: string }
export type QuotaResult = (QuotaStatus & { ok: true; refund: () => void }) | (QuotaStatus & { ok: false; reason: 'limit' | 'site' })

export type QuotaSettings = {
  anonLimit: number
  signedInLimit: number
  dailyCap: number
  timezone: string
  /** QA and testing: never limit, never count (CHAT_UNLIMITED). */
  unlimited?: boolean
}

const SITE = 'site'

export class Quota {
  private readonly store: ChatStore
  private readonly settings: QuotaSettings
  private readonly secret: string
  private readonly now: () => Date
  private lastPrunedDay = ''

  constructor(store: ChatStore, settings: QuotaSettings, secret: string, now: () => Date = () => new Date()) {
    this.store = store
    this.settings = settings
    this.secret = secret
    this.now = now
  }

  private subjects(a: Asker): string[] {
    if (a.userId) return [`user:${a.userId}`]
    const ip = `ip:${createHmac('sha256', this.secret).update(a.ip).digest('base64url').slice(0, 22)}`
    return a.visitorId ? [`visitor:${a.visitorId}`, ip] : [ip]
  }

  private limitFor(a: Asker): number {
    return a.userId ? this.settings.signedInLimit : this.settings.anonLimit
  }

  status(a: Asker): QuotaStatus {
    const now = this.now()
    const day = dayIn(this.settings.timezone, now)
    const used = Math.max(...this.subjects(a).map((s) => this.store.usageCount(s, day)))
    const limit = this.limitFor(a)
    if (this.settings.unlimited) return { limit, remaining: limit, resetsAt: nextMidnight(this.settings.timezone, now).toISOString() }
    return { limit, remaining: Math.max(0, limit - used), resetsAt: nextMidnight(this.settings.timezone, now).toISOString() }
  }

  /** Counts a question if the asker has one left. */
  consume(a: Asker): QuotaResult {
    if (this.settings.unlimited) return { ...this.status(a), ok: true, refund: () => {} }
    const now = this.now()
    const day = dayIn(this.settings.timezone, now)
    if (day !== this.lastPrunedDay) {
      this.store.pruneUsage(day)
      this.lastPrunedDay = day
    }
    const status = this.status(a)
    if (status.remaining <= 0) return { ...status, ok: false, reason: 'limit' }
    if (this.store.usageCount(SITE, day) >= this.settings.dailyCap) return { ...status, ok: false, reason: 'site' }

    const subjects = [...this.subjects(a), SITE]
    this.store.transaction(() => subjects.forEach((s) => this.store.addUsage(s, day, 1)))
    let refunded = false
    return {
      ...status,
      remaining: status.remaining - 1,
      ok: true,
      refund: () => {
        if (refunded) return
        refunded = true
        this.store.transaction(() => subjects.forEach((s) => this.store.addUsage(s, day, -1)))
      },
    }
  }
}

/** The calendar day (YYYY-MM-DD) in `timezone` at `at`. */
export function dayIn(timezone: string, at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

/** Milliseconds `timezone` is ahead of UTC at `at`. */
function offsetMs(timezone: string, at: Date): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(at)
      .map((p) => [p.type, Number(p.value)]),
  )
  const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return local - Math.floor(at.getTime() / 1000) * 1000
}

/** The next midnight in `timezone` after `at`, when the daily limits reset. */
export function nextMidnight(timezone: string, at: Date): Date {
  const [y, m, d] = dayIn(timezone, at).split('-').map(Number)
  const midnightAsUtc = Date.UTC(y, m - 1, d + 1)
  // Local midnight = that wall-clock time minus the zone's offset (checked again at the result, in case it
  // falls on the other side of a daylight-saving change).
  let t = midnightAsUtc - offsetMs(timezone, at)
  t = midnightAsUtc - offsetMs(timezone, new Date(t))
  return new Date(t)
}

import { randomBytes } from 'node:crypto'

export type EmulatorSession = {
  /** The orchestrator's session id: its only credential, so it never leaves the backend. */
  orchestratorId: string
  ip: string
  lastSeen: number
}

/** Visitors forgotten after this long without a request (the orchestrator itself ends idle sessions sooner). */
const IDLE_MS = 30 * 60_000

/**
 * Which orchestrator session each visitor has, by the random token in their cookie. In memory: after a restart a
 * visitor simply asks for a new session (and the orchestrator hands their IP's live one back).
 */
export class EmulatorSessions {
  private byToken = new Map<string, EmulatorSession>()

  add(orchestratorId: string, ip: string): string {
    this.sweep()
    const token = randomBytes(24).toString('base64url')
    this.byToken.set(token, { orchestratorId, ip, lastSeen: Date.now() })
    return token
  }

  get(token: string | undefined): EmulatorSession | undefined {
    const session = token ? this.byToken.get(token) : undefined
    if (session) session.lastSeen = Date.now()
    return session
  }

  delete(token: string | undefined) {
    if (token) this.byToken.delete(token)
  }

  get size() {
    return this.byToken.size
  }

  private sweep() {
    const cutoff = Date.now() - IDLE_MS
    for (const [token, s] of this.byToken) if (s.lastSeen < cutoff) this.byToken.delete(token)
  }
}

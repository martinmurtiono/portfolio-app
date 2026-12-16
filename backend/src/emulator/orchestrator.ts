/** A session as the orchestrator describes it (its POST /api/sessions and heartbeat answers). */
export type OrchestratorSession = {
  id: string
  state: 'queued' | 'starting' | 'ready' | 'ended'
  position?: number
  estimatedWaitSeconds?: number
  gatewayPath?: string
  expiresAt?: string
  endReason?: string
  heartbeatIntervalSeconds: number
}

export class OrchestratorError extends Error {}

/**
 * The emulator orchestrator's session API. Every request says which visitor it is for (X-Forwarded-For, with the
 * orchestrator's TRUSTED_PROXY_HOPS=1), since the orchestrator allows one session per visitor IP.
 */
export class Orchestrator {
  private base: string

  constructor(baseUrl: string) {
    this.base = baseUrl.replace(/\/+$/, '')
  }

  /** Asks for a phone. `busy` when every phone and the whole queue are taken. */
  async create(ip: string): Promise<{ busy: false; session: OrchestratorSession } | { busy: true; message?: string }> {
    const res = await this.request('POST', '/api/sessions', ip)
    if (res.status === 503) {
      const body = (await res.json().catch(() => ({}))) as { message?: string }
      return { busy: true, message: body.message }
    }
    if (!res.ok) throw new OrchestratorError(`create session: HTTP ${res.status}`)
    return { busy: false, session: (await res.json()) as OrchestratorSession }
  }

  /** The session's current state; also keeps it alive. Null once the orchestrator has forgotten it. */
  async heartbeat(id: string, ip: string): Promise<OrchestratorSession | null> {
    const res = await this.request('POST', `/api/sessions/${encodeURIComponent(id)}/heartbeat`, ip)
    if (res.status === 404) return null
    if (!res.ok) throw new OrchestratorError(`heartbeat: HTTP ${res.status}`)
    return (await res.json()) as OrchestratorSession
  }

  /** Gives the phone back. */
  async end(id: string, ip: string): Promise<void> {
    const res = await this.request('DELETE', `/api/sessions/${encodeURIComponent(id)}`, ip)
    if (!res.ok && res.status !== 404) throw new OrchestratorError(`end session: HTTP ${res.status}`)
  }

  /** The session's scrcpy WebSocket on the orchestrator's gateway. */
  streamUrl(id: string): string {
    return `${this.base.replace(/^http/, 'ws')}/e/${encodeURIComponent(id)}/api/v1/emulator/scrcpy`
  }

  private async request(method: string, path: string, ip: string): Promise<Response> {
    try {
      return await fetch(this.base + path, { method, headers: { 'X-Forwarded-For': ip }, signal: AbortSignal.timeout(10_000) })
    } catch (err) {
      throw new OrchestratorError(`${method} ${path}: ${(err as Error).message}`)
    }
  }
}

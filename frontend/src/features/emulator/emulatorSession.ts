/**
 * Asks the site's backend for an Android emulator to try an app on, waits in line if needed, keeps the session alive, and
 * says when the phone is ready to stream (with scrcpyPlayer.ts, from STREAM_URL).
 *
 * The backend (/api/emulator) does all the talking to whatever runs the phones; the session itself is an httpOnly
 * cookie, so nothing here (or in page scripts) ever holds a credential.
 *
 *   const session = new EmulatorSession((s) => render(s))
 *   await session.start()
 *   // s.state === 'ready'  →  new ScrcpyPlayer(canvas, STREAM_URL, onState)
 *   session.end()  // when the dialog closes
 */

const API = '/api/emulator'
/** The phone's screen and input, over a WebSocket on the site's own origin. */
export const STREAM_URL = `${API}/stream`

export type EmulatorSessionState =
  | { state: 'connecting' }
  | { state: 'busy'; message: string }
  | { state: 'queued'; position: number; estimatedWaitSeconds?: number }
  | { state: 'starting'; estimatedWaitSeconds?: number }
  | { state: 'ready'; expiresAt: Date }
  | { state: 'ended'; reason: string }
  | { state: 'error'; message: string }

/** The backend's answer about a session (backend/src/emulator/routes.ts). */
type EmulatorView = {
  state: 'queued' | 'starting' | 'ready' | 'ended'
  position?: number
  estimatedWaitSeconds?: number
  expiresAt?: string
  endReason?: string
  heartbeatIntervalSeconds: number
}

export class EmulatorSession {
  private onChange: (s: EmulatorSessionState) => void
  private active = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private stopped = false
  private unload = () => this.end()

  constructor(onChange: (s: EmulatorSessionState) => void) {
    this.onChange = onChange
  }

  async start() {
    this.stopped = false
    this.onChange({ state: 'connecting' })
    try {
      const res = await fetch(`${API}/session`, { method: 'POST' })
      if (res.status === 503) {
        const body = await res.json().catch(() => ({}))
        this.onChange({ state: 'busy', message: body.message ?? 'All phones are in use right now.' })
        return
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const view: EmulatorView = await res.json()
      this.active = true
      if (this.stopped) {
        // end() ran while the request was in flight: give the phone straight back.
        this.end()
        return
      }
      addEventListener('pagehide', this.unload)
      this.apply(view)
    } catch (err) {
      this.onChange({ state: 'error', message: `Could not reach the emulator service (${(err as Error).message}).` })
    }
  }

  /** Gives the phone back. Safe to call more than once, and from page unload. */
  end() {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    removeEventListener('pagehide', this.unload)
    if (!this.active) return
    navigator.sendBeacon(`${API}/session/end`)
    this.active = false
  }

  private apply(view: EmulatorView) {
    if (this.stopped) return
    switch (view.state) {
      case 'queued':
        this.onChange({ state: 'queued', position: view.position ?? 1, estimatedWaitSeconds: view.estimatedWaitSeconds })
        break
      case 'starting':
        this.onChange({ state: 'starting', estimatedWaitSeconds: view.estimatedWaitSeconds })
        break
      case 'ready':
        this.onChange({ state: 'ready', expiresAt: new Date(view.expiresAt!) })
        break
      case 'ended':
        this.active = false
        removeEventListener('pagehide', this.unload)
        this.onChange({ state: 'ended', reason: view.endReason ?? 'ended' })
        return
    }
    // Poll quickly while waiting; once ready, just keep the session alive.
    const delay = view.state === 'ready' ? view.heartbeatIntervalSeconds * 1000 : 2000
    this.timer = setTimeout(() => this.poll(), delay)
  }

  private async poll() {
    if (this.stopped || !this.active) return
    try {
      const res = await fetch(`${API}/session`)
      if (res.status === 404) return this.apply({ state: 'ended', endReason: 'expired', heartbeatIntervalSeconds: 0 })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      this.apply(await res.json())
    } catch {
      // Network blip: try again shortly.
      if (!this.stopped) this.timer = setTimeout(() => this.poll(), 3000)
    }
  }
}

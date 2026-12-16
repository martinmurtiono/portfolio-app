import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { IncomingMessage } from 'node:http'
import { clientIp } from '../clientIp.ts'
import type { Config } from '../config.ts'
import type { Orchestrator, OrchestratorSession } from './orchestrator.ts'
import type { EmulatorSessions } from './sessions.ts'

/** The visitor's emulator session token. httpOnly: page scripts never see it; scoped to the emulator API. */
export const COOKIE = 'emulator_session'
export const COOKIE_PATH = '/api/emulator'

/** What the browser learns about its session: its state, and nothing about where or how the phone runs. */
export type EmulatorView = {
  state: OrchestratorSession['state']
  position?: number
  estimatedWaitSeconds?: number
  expiresAt?: string
  endReason?: string
  heartbeatIntervalSeconds: number
}

export function toView(s: OrchestratorSession): EmulatorView {
  return {
    state: s.state,
    position: s.position,
    estimatedWaitSeconds: s.estimatedWaitSeconds,
    expiresAt: s.expiresAt,
    endReason: s.endReason,
    heartbeatIntervalSeconds: s.heartbeatIntervalSeconds,
  }
}

type Deps = { config: Config; orchestrator: Orchestrator; sessions: EmulatorSessions }

/**
 * The Android emulator for the live app demos, under /api/emulator:
 *
 *   POST /session        get a phone (or the one this visitor already has): queued / starting / ready
 *   GET  /session        its state now; also keeps it alive (poll while waiting, heartbeat once ready)
 *   POST /session/end    give it back (also as DELETE /session; POST works with navigator.sendBeacon)
 *   WS   /stream         the phone's screen and input (stream.ts)
 */
export function emulatorRoutes({ config, orchestrator, sessions }: Deps) {
  const app = new Hono()
  const ipOf = (c: Context) => {
    const incoming = (c.env as { incoming?: IncomingMessage } | undefined)?.incoming
    return clientIp(c.req.header('x-forwarded-for'), incoming?.socket.remoteAddress, config.trustedProxyHops)
  }
  const forget = (c: Context, token: string | undefined) => {
    sessions.delete(token)
    deleteCookie(c, COOKIE, { path: COOKIE_PATH })
  }

  app.post('/session', async (c) => {
    const ip = ipOf(c)
    const token = getCookie(c, COOKIE)
    const current = sessions.get(token)
    if (current) {
      const s = await orchestrator.heartbeat(current.orchestratorId, ip)
      if (s && s.state !== 'ended') return c.json(toView(s))
      sessions.delete(token)
    }
    const created = await orchestrator.create(ip)
    if (created.busy) {
      return c.json({ error: 'busy', message: created.message ?? 'All phones are in use right now. Try again in a few minutes.' }, 503)
    }
    setCookie(c, COOKIE, sessions.add(created.session.id, ip), {
      path: COOKIE_PATH,
      httpOnly: true,
      sameSite: 'Strict',
      secure: config.secureCookies,
    })
    return c.json(toView(created.session), 201)
  })

  app.get('/session', async (c) => {
    const token = getCookie(c, COOKIE)
    const current = sessions.get(token)
    if (!current) return c.json({ error: 'no session' }, 404)
    const s = await orchestrator.heartbeat(current.orchestratorId, ipOf(c))
    if (!s) {
      forget(c, token)
      return c.json({ error: 'no session' }, 404)
    }
    if (s.state === 'ended') forget(c, token)
    return c.json(toView(s))
  })

  const end = async (c: Context) => {
    const token = getCookie(c, COOKIE)
    const current = sessions.get(token)
    forget(c, token)
    if (current) await orchestrator.end(current.orchestratorId, ipOf(c))
    return c.body(null, 204)
  }
  app.post('/session/end', end)
  app.delete('/session', end)

  return app
}

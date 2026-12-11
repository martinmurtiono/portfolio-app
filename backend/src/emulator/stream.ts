import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer, type RawData } from 'ws'
import { clientIp } from '../clientIp.ts'
import type { Config } from '../config.ts'
import type { Orchestrator } from './orchestrator.ts'
import { COOKIE } from './routes.ts'
import type { EmulatorSessions } from './sessions.ts'

export const STREAM_PATH = '/api/emulator/stream'

/** Past this much video waiting for a slow visitor, stop reading from the orchestrator until it drains. */
const BACKLOG_HIGH = 1024 * 1024
const BACKLOG_LOW = 128 * 1024

type Deps = { config: Config; orchestrator: Orchestrator; sessions: EmulatorSessions }

/**
 * Relays a visitor's phone stream: the browser's WebSocket (/api/emulator/stream, with its session cookie) to the
 * orchestrator's scrcpy gateway for that visitor's session. Messages pass through unchanged: video packets down,
 * input up (the orchestrator checks input against its allowlist). Close codes pass through too, so the player
 * can tell a finished session (4000) or a stream taken over by another tab (4002) from a lost connection.
 *
 * A slow visitor's backlog pauses reading from the orchestrator, whose own backlog handling then drops frames and
 * asks the phone for a fresh key frame.
 */
export class EmulatorStreams {
  private wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false })
  private deps: Deps

  constructor(deps: Deps) {
    this.deps = deps
  }

  /** For the HTTP server's 'upgrade' event. */
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const reject = (code: number, text: string) => {
      socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    }
    if (new URL(req.url ?? '/', 'http://x').pathname !== STREAM_PATH) return reject(404, 'Not Found')
    // Only the site's own pages may open it (the cookie is SameSite=Strict as well).
    if (!sameSite(req)) return reject(403, 'Forbidden')
    const token = readCookie(req.headers.cookie, COOKIE)
    const session = this.deps.sessions.get(token)
    if (!session) return reject(401, 'Unauthorized')
    const ip = clientIp(header(req, 'x-forwarded-for'), req.socket.remoteAddress, this.deps.config.trustedProxyHops)
    this.wss.handleUpgrade(req, socket, head, (browser) => this.relay(browser, session.orchestratorId, ip))
  }

  close() {
    for (const ws of this.wss.clients) ws.terminate()
    this.wss.close()
  }

  private relay(browser: WebSocket, orchestratorId: string, ip: string) {
    const upstream = new WebSocket(this.deps.orchestrator.streamUrl(orchestratorId), {
      headers: { 'X-Forwarded-For': ip },
      perMessageDeflate: false,
    })
    let paused = false

    upstream.on('message', (data: RawData, isBinary) => {
      if (!isBinary || browser.readyState !== WebSocket.OPEN) return
      browser.send(data, { binary: true }, () => {
        if (paused && browser.bufferedAmount < BACKLOG_LOW) {
          paused = false
          upstream.resume()
        }
      })
      if (!paused && browser.bufferedAmount > BACKLOG_HIGH) {
        paused = true
        upstream.pause()
      }
    })
    browser.on('message', (data: RawData, isBinary) => {
      if (isBinary && upstream.readyState === WebSocket.OPEN) upstream.send(data, { binary: true })
    })

    // The orchestrator refused the stream: the session has no phone (any more).
    upstream.on('unexpected-response', (_req, res) => {
      res.resume()
      closeWith(browser, 4001, 'no phone for this session')
      upstream.terminate()
    })
    upstream.on('close', (code, reason) => closeWith(browser, code, reason.toString()))
    upstream.on('error', () => closeWith(browser, 1011, 'phone unavailable'))
    browser.on('close', () => {
      if (upstream.readyState === WebSocket.CONNECTING) upstream.terminate()
      else upstream.close(1000)
    })
    browser.on('error', () => browser.terminate())
  }
}

/** Closes with the same code when it may be sent on (1005/1006 and the like are only ever local). */
function closeWith(ws: WebSocket, code: number, reason: string) {
  if (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING) return
  const sendable = code === 1000 || (code >= 1011 && code <= 1014) || (code >= 4000 && code <= 4999)
  ws.close(sendable ? code : 1011, reason.slice(0, 120))
}

function header(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name]
  return Array.isArray(v) ? v.join(', ') : v
}

/** The Origin's host name matches the Host the request was sent to (ports aside: proxies may drop them). */
function sameSite(req: IncomingMessage): boolean {
  const origin = header(req, 'origin')
  const host = header(req, 'host')
  if (!origin || !host) return false
  try {
    return new URL(origin).hostname === new URL(`http://${host}`).hostname
  } catch {
    return false
  }
}

function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  for (const part of (cookieHeader ?? '').split(';')) {
    const eq = part.indexOf('=')
    if (eq > 0 && part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim())
  }
  return undefined
}

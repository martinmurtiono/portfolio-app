/**
 * A stand-in for ../emulator-orchestrator, so the browser tests need no Docker, no emulator and no network.
 *
 * - The REST API (/emulator/api/sessions…) is answered from a script of session views: the first one answers
 *   POST /sessions, each heartbeat moves on to the next, and the last one repeats.
 * - fakeEmulator() also answers the gateway's scrcpy WebSocket (…/scrcpy) like the orchestrator does: it plays
 *   e2e/fixtures/phone.scrcpy, a few seconds of real scrcpy packets recorded from the emulator (242×540 H.264),
 *   on a loop, so the app's actual WebCodecs decoder gets real video. Every control message the page sends
 *   back (touches, keys, text) is recorded.
 */
import { readFileSync } from 'node:fs'
import { test as base, expect, type Page, type Route, type WebSocketRoute } from '@playwright/test'

export type SessionView = {
  id: string
  state: 'queued' | 'starting' | 'ready' | 'ended'
  position?: number
  estimatedWaitSeconds?: number
  gatewayPath?: string
  expiresAt?: string
  endReason?: string
  heartbeatIntervalSeconds: number
}
/** A scripted answer: a session view, or an HTTP error. */
export type Step = SessionView | { status: number; body?: unknown }

export const SESSION_ID = 'test-session-0123456789'

export const view = {
  queued: (position: number, estimatedWaitSeconds = 60): SessionView => ({ id: SESSION_ID, state: 'queued', position, estimatedWaitSeconds, heartbeatIntervalSeconds: 15 }),
  starting: (estimatedWaitSeconds = 30): SessionView => ({ id: SESSION_ID, state: 'starting', estimatedWaitSeconds, heartbeatIntervalSeconds: 15 }),
  ready: (secondsLeft = 600): SessionView => ({
    id: SESSION_ID,
    state: 'ready',
    gatewayPath: `/e/${SESSION_ID}`,
    expiresAt: new Date(Date.now() + secondsLeft * 1000).toISOString(),
    heartbeatIntervalSeconds: 15,
  }),
  ended: (endReason: string): SessionView => ({ id: SESSION_ID, state: 'ended', endReason, heartbeatIntervalSeconds: 15 }),
}

/** The recorded stream, split into packets: [session, config, key frame, delta frames…]. */
const RECORDING = splitPackets(readFileSync(new URL('./fixtures/phone.scrcpy', import.meta.url)))
/** The phone's screen size in the recording (from its session packet). */
export const SCREEN = { width: RECORDING[0].readUInt32BE(4), height: RECORDING[0].readUInt32BE(8) }

function splitPackets(buf: Buffer): Buffer[] {
  const out: Buffer[] = []
  for (let i = 0; i < buf.length; ) {
    const size = buf[i] & 0x80 ? 0 : buf.readUInt32BE(i + 8)
    out.push(buf.subarray(i, i + 12 + size))
    i += 12 + size
  }
  return out
}

export class MockOrchestrator {
  /** Requests the page made, in order, e.g. "POST /api/sessions". */
  readonly calls: string[] = []
  private steps: Step[] = [view.ready()]
  private next = 0
  private page: Page

  constructor(page: Page) {
    this.page = page
  }

  /** What the API answers: the first step for POST /sessions, then one step per heartbeat (the last one repeats). */
  script(...steps: Step[]) {
    this.steps = steps
    this.next = 0
    return this
  }

  get ended() {
    return this.calls.some((c) => /\/end$/.test(c) || c.startsWith('DELETE'))
  }

  async install() {
    await this.page.route('**/emulator/api/**', (route) => this.answer(route))
    return this
  }

  private async answer(route: Route) {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace(/^\/emulator/, '')
    this.calls.push(`${req.method()} ${path}`)
    if (path === '/api/status') return route.fulfill({ json: { acceptingSessions: true } })
    if (/\/end$/.test(path) || req.method() === 'DELETE') return route.fulfill({ status: 204 })
    const step = this.steps[Math.min(this.next, this.steps.length - 1)]
    this.next++
    if ('status' in step) return route.fulfill({ status: step.status, json: step.body ?? { error: 'mock' } })
    return route.fulfill({ status: path === '/api/sessions' ? 201 : 200, json: step })
  }

  /**
   * Answers the scrcpy WebSocket with the recorded phone. With `{ silent: true }` the socket opens but no video
   * comes, like a phone whose stream can't reach the browser. `closeFirst` closes the first socket(s) with that
   * code right after the first frames, to test reconnecting.
   */
  async fakeEmulator(opts: { silent?: boolean; closeFirst?: { code: number; times?: number } } = {}) {
    const emu = new FakeEmulator()
    await this.page.routeWebSocket(/\/scrcpy$/, (ws) => emu.attach(ws, opts))
    return emu
  }
}

export class FakeEmulator {
  /** Control messages the phone received, as bytes. */
  readonly received: number[][] = []
  /** URLs of the sockets the page opened. */
  readonly urls: string[] = []
  private closedSoFar = 0

  attach(ws: WebSocketRoute, opts: { silent?: boolean; closeFirst?: { code: number; times?: number } }) {
    this.urls.push(ws.url())
    ws.onMessage((m) => {
      if (typeof m !== 'string') this.received.push(Array.from(m))
    })
    if (opts.silent) return
    let i = 0
    let pts = 0n
    let open = true
    ws.onClose(() => (open = false))
    const tick = () => {
      if (!open) return
      // After the last frame, start over from the config packet and key frame, with timestamps still rising.
      if (i >= RECORDING.length) i = 1
      const p = Buffer.from(RECORDING[i++])
      if (!(p[0] & 0xc0)) p.writeBigUInt64BE((BigInt(p.readBigUInt64BE(0)) & 0xe000000000000000n) | pts)
      pts += 33_333n
      ws.send(p)
      if (opts.closeFirst && this.closedSoFar < (opts.closeFirst.times ?? 1) && i === 6) {
        this.closedSoFar++
        open = false
        void ws.close({ code: opts.closeFirst.code, reason: 'mock' })
        return
      }
      setTimeout(tick, i <= 3 ? 0 : 33)
    }
    tick()
  }

  /** The control messages of one type (scrcpy's first byte: 0 key, 1 text, 2 touch, 3 scroll, 4 back). */
  messages(type: number) {
    return this.received.filter((m) => m[0] === type)
  }
}

/** Decodes a scrcpy touch message (see the orchestrator's src/scrcpy.ts). */
export function touchFields(m: number[]) {
  const v = new DataView(new Uint8Array(m).buffer)
  return {
    action: v.getUint8(1),
    pointerId: v.getBigInt64(2),
    x: v.getInt32(10),
    y: v.getInt32(14),
    width: v.getUint16(18),
    height: v.getUint16(20),
    pressure: v.getUint16(22),
  }
}

/**
 * Runs in the page before the app: counts frames drawn on canvases, and the WebRTC connections made (there
 * should be none now).
 */
function pageSide() {
  const w = window as any
  w.__draws = 0
  w.__peers = 0
  const drawImage = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: any[]) {
    if (typeof VideoFrame !== 'undefined' && args[0] instanceof VideoFrame) w.__draws++
    return (drawImage as any).apply(this, args)
  } as typeof drawImage
  if (typeof RTCPeerConnection !== 'undefined') {
    const Real = RTCPeerConnection
    w.RTCPeerConnection = function (this: unknown, ...args: any[]) {
      w.__peers++
      return new (Real as any)(...args)
    }
  }
}

type Fixtures = {
  orchestrator: MockOrchestrator
  /**
   * Console errors and failed requests. Checked after every test: it fails if any are left. A test that
   * provokes an error on purpose removes it with expectErrors().
   */
  pageErrors: string[]
}

export const test = base.extend<Fixtures>({
  pageErrors: [async ({ page }, provide) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    page.on('console', (m) => {
      // Mocked 5xx answers are logged by the browser as "Failed to load resource"; tests that use them say so.
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`)
    })
    page.on('requestfailed', (r) => {
      if (!/\/end$/.test(r.url())) errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`)
    })
    await provide(errors)
    expect(errors, 'unexpected console errors or failed requests').toEqual([])
  }, { auto: true }],
  orchestrator: async ({ page }, provide) => {
    await page.addInitScript(pageSide)
    const mock = await new MockOrchestrator(page).install()
    await provide(mock)
  },
})

export { expect }

/** Removes errors a test caused on purpose (e.g. a mocked 502), so only unexpected ones fail it. */
export function expectErrors(errors: string[], pattern: RegExp) {
  const before = errors.length
  for (let i = errors.length - 1; i >= 0; i--) if (pattern.test(errors[i])) errors.splice(i, 1)
  expect(before - errors.length, `expected an error matching ${pattern}`).toBeGreaterThan(0)
}

/** Waits for the intro animation, then moves to the Projects page with its tab. */
export async function openProjects(page: Page) {
  await page.goto('/')
  const tab = page.locator('.pages__page').first().locator('a.tab', { hasText: /projects/i })
  await expect(tab).toBeVisible({ timeout: 15_000 })
  await expect(async () => {
    await tab.click()
    await expect(page.locator('.pages__page').nth(1)).not.toHaveAttribute('inert', { timeout: 1000 })
  }).toPass({ timeout: 15_000 })
  await page.waitForTimeout(900) // the slide between pages
}

/**
 * Waits until the phone shows decoded video and the status overlay has gone. In that order: the overlay is
 * absent before the demo has rendered at all, and the app removes it a moment after the first frame.
 */
export async function expectPhoneShowing(page: Page, timeout = 15_000) {
  await expect.poll(() => framesDrawn(page), { timeout }).toBeGreaterThan(0)
  await expect(page.locator('.phone__status')).toHaveCount(0, { timeout })
  await expect(page.locator('canvas.phone__display')).toBeVisible()
}

/** How many video frames the page has drawn so far. */
export function framesDrawn(page: Page): Promise<number> {
  return page.evaluate(() => (window as any).__draws as number)
}

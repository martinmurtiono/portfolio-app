/**
 * A stand-in for the backend's chat API (/api/chat) and sign-in (/api/auth), so the browser tests need no
 * backend, no models and no GPU. (The RAG pipeline itself is tested in backend/test/chat.test.ts.)
 *
 * - GET /api/chat/status answers `status` (change it to test other states).
 * - POST /api/chat/ask answers with the scripted events as Server-Sent Events, or with an HTTP error, after
 *   an optional delay; it counts the question against `status.remaining` like the real thing.
 */
import type { Page, Route } from '@playwright/test'

export type ChatStatus = {
  available: boolean
  limit: number
  remaining: number
  resetsAt: string
  // TODO(linkedin-sign-in): the server sends these only with sign-in switched on.
  signedInLimit?: number
  signedIn?: boolean
  name?: string
  linkedin?: boolean
  unlimited?: boolean
}

export type ChatEvent =
  | { type: 'queued'; ahead: number }
  | { type: 'token'; text: string }
  | { type: 'done'; remaining?: number; limit?: number }
  | { type: 'error'; error: string; message: string }

export const ANSWER = 'Martin is a software engineer in Austin, TX who builds backend systems, APIs and Android apps.'

export class MockChatApi {
  status: ChatStatus = {
    available: true,
    limit: 5,
    remaining: 5,
    resetsAt: new Date(Date.now() + 6 * 3600_000).toISOString(),
    // TODO(linkedin-sign-in): signedInLimit: 20, signedIn: false, linkedin: true,
  }
  /** What the next questions are answered with. */
  events: ChatEvent[] = [
    { type: 'token', text: 'Martin is a software engineer ' },
    { type: 'token', text: 'in Austin, TX who builds backend systems, APIs and Android apps.' },
    { type: 'done' },
  ]
  /** Answer the next questions with this HTTP error instead. */
  httpError: { status: number; body: unknown } | null = null
  delayMs = 0
  /** Questions asked, in order. */
  readonly questions: string[] = []
  readonly calls: string[] = []
  private page: Page

  constructor(page: Page) {
    this.page = page
  }

  async install() {
    await this.page.route('**/api/chat/**', (route) => this.answer(route))
    await this.page.route('**/api/auth/**', (route) => this.answer(route))
    return this
  }

  private async answer(route: Route) {
    const req = route.request()
    const path = new URL(req.url()).pathname
    this.calls.push(`${req.method()} ${path}`)
    if (path === '/api/chat/status') return route.fulfill({ json: this.status })
    if (path === '/api/chat/reset' || path === '/api/auth/logout') {
      if (path === '/api/auth/logout') this.status = { ...this.status, signedIn: false, name: undefined, limit: 5, remaining: 5 }
      return route.fulfill({ status: 204 })
    }
    if (path === '/api/chat/ask') {
      this.questions.push((req.postDataJSON() as { question: string }).question)
      if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs))
      if (this.httpError) return route.fulfill({ status: this.httpError.status, json: this.httpError.body })
      const ok = this.events.some((e) => e.type === 'done')
      if (ok && !this.status.unlimited) this.status = { ...this.status, remaining: Math.max(0, this.status.remaining - 1) }
      const body = this.events
        .map(({ type, ...data }) => {
          const payload = type === 'done' ? { remaining: this.status.remaining, limit: this.status.limit, ...data } : data
          return `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`
        })
        .join('')
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body })
    }
    return route.fulfill({ status: 404, json: { error: 'not found' } })
  }
}

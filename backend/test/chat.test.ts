import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, test } from 'node:test'
import { createApp, createDeps } from '../src/app.ts'
import { dayIn, nextMidnight, Quota } from '../src/chat/quota.ts'
import { RagClient } from '../src/chat/rag.ts'
import { ChatService } from '../src/chat/service.ts'
import { ChatStore } from '../src/chat/store.ts'
import { config } from '../src/config.ts'

// ---- question limits

describe('quota', () => {
  const settings = { anonLimit: 5, signedInLimit: 20, dailyCap: 1000, timezone: 'America/Chicago' }
  let store: ChatStore
  let now: Date
  let quota: Quota
  beforeEach(() => {
    store = new ChatStore(':memory:')
    now = new Date('2026-12-13T18:00:00Z') // noon in Chicago
    quota = new Quota(store, settings, 'secret', () => now)
  })

  test('anonymous visitors get 5 a day per browser', () => {
    for (let i = 4; i >= 0; i--) {
      const r = quota.consume({ visitorId: 'a', ip: '1.1.1.1' })
      assert.ok(r.ok)
      assert.equal(r.remaining, i)
    }
    assert.equal(quota.consume({ visitorId: 'a', ip: '1.1.1.1' }).ok, false)
  })

  test('a new browser on the same IP is still limited (clearing cookies does not reset it)', () => {
    for (let i = 0; i < 5; i++) assert.ok(quota.consume({ visitorId: `v${i}`, ip: '2.2.2.2' }).ok)
    assert.equal(quota.consume({ visitorId: 'fresh', ip: '2.2.2.2' }).ok, false)
    assert.ok(quota.consume({ visitorId: 'other', ip: '3.3.3.3' }).ok)
  })

  test('LinkedIn members get 20 a day, per account', () => {
    for (let i = 0; i < 20; i++) assert.ok(quota.consume({ userId: 'li-1', ip: '4.4.4.4' }).ok)
    const r = quota.consume({ userId: 'li-1', ip: '4.4.4.4' })
    assert.equal(r.ok, false)
    assert.equal(r.limit, 20)
  })

  test('limits reset at midnight in the configured time zone', () => {
    for (let i = 0; i < 5; i++) quota.consume({ visitorId: 'a', ip: '1.1.1.1' })
    assert.equal(quota.status({ visitorId: 'a', ip: '1.1.1.1' }).resetsAt, '2026-12-14T06:00:00.000Z')
    now = new Date('2026-12-14T05:59:00Z') // 23:59 in Chicago
    assert.equal(quota.consume({ visitorId: 'a', ip: '1.1.1.1' }).ok, false)
    now = new Date('2026-12-14T06:01:00Z') // 00:01
    assert.ok(quota.consume({ visitorId: 'a', ip: '1.1.1.1' }).ok)
  })

  test('the site-wide cap stops everyone', () => {
    const capped = new Quota(store, { ...settings, dailyCap: 3 }, 'secret', () => now)
    for (let i = 0; i < 3; i++) assert.ok(capped.consume({ visitorId: `v${i}`, ip: `9.9.9.${i}` }).ok)
    const r = capped.consume({ visitorId: 'late', ip: '8.8.8.8' })
    assert.equal(r.ok, false)
    assert.equal(!r.ok && r.reason, 'site')
  })

  test('unlimited (CHAT_UNLIMITED): nobody is stopped and nothing is counted', () => {
    const open = new Quota(store, { ...settings, dailyCap: 2, unlimited: true }, 'secret', () => now)
    for (let i = 0; i < 10; i++) {
      const r = open.consume({ visitorId: 'a', ip: '1.1.1.1' })
      assert.ok(r.ok)
      assert.equal(r.remaining, 5)
    }
    assert.equal(open.status({ visitorId: 'a', ip: '1.1.1.1' }).remaining, 5)
    assert.equal((store.db.prepare('SELECT count(*) AS n FROM usage').get() as { n: number }).n, 0)
  })

  test('a refunded question does not count', () => {
    const r = quota.consume({ visitorId: 'a', ip: '1.1.1.1' })
    assert.ok(r.ok)
    r.refund()
    r.refund()
    assert.equal(quota.status({ visitorId: 'a', ip: '1.1.1.1' }).remaining, 5)
  })

  test('IPs are stored only as hashes', () => {
    quota.consume({ visitorId: 'a', ip: '203.0.113.7' })
    const subjects = store.db.prepare('SELECT subject FROM usage').all() as { subject: string }[]
    assert.ok(subjects.every((s) => !s.subject.includes('203.0.113.7')))
  })

  test('day boundaries across daylight saving time', () => {
    assert.equal(dayIn('America/Chicago', new Date('2026-03-08T05:30:00Z')), '2026-03-07')
    assert.equal(nextMidnight('America/Chicago', new Date('2026-03-08T12:00:00Z')).toISOString(), '2026-03-09T05:00:00.000Z')
    assert.equal(nextMidnight('UTC', new Date('2026-07-01T23:59:59Z')).toISOString(), '2026-07-02T00:00:00.000Z')
  })
})

// ---- the API, end to end, against a fake rag-chatbot

const KEY = 'test-rag-key'
const rag = {
  ready: true,
  /** Requests to /v1/answer, as sent. */
  requests: [] as { auth?: string; body: { question: string; history: { question: string; answer: string }[] } }[],
  /** What /v1/answer streams back; `status` other than 200 answers with that status instead. */
  respond: (_q: string): { status?: number; events: [string, Record<string, unknown>][] } => ({ events: [] }),
}
const ragServer: Server = createServer(async (req, res) => {
  if (req.url === '/health') return res.end(JSON.stringify({ status: 'ok', ready: rag.ready }))
  let body = ''
  for await (const chunk of req) body += chunk
  const parsed = JSON.parse(body)
  rag.requests.push({ auth: req.headers.authorization, body: parsed })
  if (req.headers.authorization !== `Bearer ${KEY}`) return res.writeHead(401).end('{"detail":"missing or wrong API key"}')
  const { status = 200, events } = rag.respond(parsed.question)
  if (status !== 200) return res.writeHead(status).end('{}')
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  for (const [name, data] of events) res.write(`event: ${name}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`)
  res.end()
})

const answered = (text: string): { events: [string, Record<string, unknown>][] } => ({
  events: [...(text.match(/.{1,6}/g) ?? []).map((t): [string, Record<string, unknown>] => ['token', { text: t }]), ['done', { outcome: 'answered', answer: text }]],
})

type SseEvent = { event: string; data: Record<string, unknown> }
function parseSse(text: string): SseEvent[] {
  return text
    .split('\n\n')
    .filter((b) => b.includes('data:'))
    .map((block) => {
      const event = /^event: ?(.*)$/m.exec(block)?.[1] ?? 'message'
      const data = /^data: ?(.*)$/m.exec(block)?.[1] ?? '{}'
      return { event, data: JSON.parse(data) }
    })
}
const answerOf = (events: SseEvent[]) => events.filter((e) => e.event === 'token').map((e) => e.data.text).join('')

describe('chat API', () => {
  let chat: ChatService
  let app: ReturnType<typeof createApp>

  const ask = (question: string, { ip = '10.0.0.1', cookie = '', origin = 'http://localhost:8080' } = {}) =>
    app.request('/api/chat/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin, Host: 'localhost:8080', 'X-Forwarded-For': ip, Cookie: cookie },
      body: JSON.stringify({ question }),
    })
  const status = async (ip: string) =>
    (await (await app.request('/api/chat/status', { headers: { 'X-Forwarded-For': ip } })).json()) as Record<string, unknown>

  before(async () => {
    ragServer.listen(0, '127.0.0.1')
    await once(ragServer, 'listening')
    const url = `http://127.0.0.1:${(ragServer.address() as AddressInfo).port}`
    const settings = { ...config.chat, dbPath: ':memory:', ragUrl: url, ragApiKey: KEY }
    chat = new ChatService(settings, 'test-secret', { rag: new RagClient(url, KEY), log: () => {} })
    await chat.start()
    app = createApp(createDeps(config, chat))
  })

  beforeEach(() => {
    rag.requests.length = 0
    rag.respond = () => answered('Martin lifts weights and built GorillaLifts.')
  })

  after(() => {
    chat.stop()
    ragServer.close()
  })

  test('status before asking', async () => {
    const body = await status('10.0.0.9')
    assert.equal(body.available, true)
    assert.equal(body.remaining, 10)
    // assert.equal(body.signedIn, false) // TODO(linkedin-sign-in)
    assert.equal('signedIn' in body, false)
  })

  test('relays the answer with the key, and only the answer and the count reach the browser', async () => {
    rag.respond = () => ({
      events: [
        ['queued', { ahead: 0 }],
        ['token', { text: 'Martin lifts ' }],
        ['token', { text: 'weights.' }],
        ['done', { outcome: 'answered', answer: 'Martin lifts weights.' }],
      ],
    })
    const res = await ask('  What does   Martin do for fun? ', { ip: '10.0.0.2' })
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/)
    assert.match(res.headers.get('set-cookie') ?? '', /chat_visitor=[\w-]{24}; .*HttpOnly/)
    const events = parseSse(await res.text())
    assert.deepEqual(events, [
      { event: 'queued', data: { ahead: 0 } },
      { event: 'token', data: { text: 'Martin lifts ' } },
      { event: 'token', data: { text: 'weights.' } },
      { event: 'done', data: { remaining: 9, limit: 10 } },
    ])
    assert.deepEqual(rag.requests, [{ auth: `Bearer ${KEY}`, body: { question: 'What does Martin do for fun?', history: [] } }])
  })

  test('follow-ups go with the conversation so far, kept by the server; reset forgets it', async () => {
    const first = await ask('Does Martin lift weights?', { ip: '10.0.0.4' })
    const cookie = (first.headers.get('set-cookie') ?? '').split(';')[0]
    await first.text()
    await (await ask('What app did he write for that?', { ip: '10.0.0.4', cookie })).text()
    assert.deepEqual(rag.requests[1].body.history, [
      { question: 'Does Martin lift weights?', answer: 'Martin lifts weights and built GorillaLifts.' },
    ])
    const reset = await app.request('/api/chat/reset', {
      method: 'POST',
      headers: { Origin: 'http://localhost:8080', Host: 'localhost:8080', 'X-Forwarded-For': '10.0.0.4', Cookie: cookie },
    })
    assert.equal(reset.status, 204)
    await (await ask('And then?', { ip: '10.0.0.4', cookie })).text()
    assert.deepEqual(rag.requests[2].body.history, [])
  })

  test('canned replies (off-topic, not covered) count, but are not remembered', async () => {
    rag.respond = () => ({ events: [['token', { text: 'I only answer questions about Martin.' }], ['done', { outcome: 'off-topic' }]] })
    const first = await ask('What is the capital of France?', { ip: '10.0.0.3' })
    const cookie = (first.headers.get('set-cookie') ?? '').split(';')[0]
    const events = parseSse(await first.text())
    assert.equal(answerOf(events), 'I only answer questions about Martin.')
    assert.deepEqual(events.at(-1), { event: 'done', data: { remaining: 9, limit: 10 } })
    await (await ask('And Spain?', { ip: '10.0.0.3', cookie })).text()
    assert.deepEqual(rag.requests[1].body.history, [])
  })

  test('the 11th question of the day is refused with 429, without asking rag-chatbot', async () => {
    const ip = '10.0.0.5'
    for (let i = 0; i < 10; i++) await (await ask('Does Martin lift weights?', { ip })).text()
    const res = await ask('Does Martin lift weights?', { ip })
    assert.equal(res.status, 429)
    const body = (await res.json()) as Record<string, unknown>
    assert.equal(body.error, 'limit')
    assert.equal(body.remaining, 0)
    assert.ok(Date.parse(String(body.resetsAt)) > Date.now())
    assert.equal(rag.requests.length, 10)
  })

  test('rejects other origins, empty and overlong questions', async () => {
    assert.equal((await ask('Does Martin lift?', { origin: 'https://evil.example' })).status, 403)
    assert.equal((await ask('   ', { ip: '10.0.0.6' })).status, 400)
    assert.equal((await ask('x'.repeat(501), { ip: '10.0.0.6' })).status, 400)
    assert.equal(rag.requests.length, 0)
  })

  test('busy: the error is passed on and the question is given back', async () => {
    rag.respond = () => ({ events: [['error', { error: 'busy', message: 'Lots of people are asking right now. Try again in a minute.' }]] })
    const events = parseSse(await (await ask('Does Martin lift weights?', { ip: '10.0.1.1' })).text())
    assert.deepEqual(events.at(-1), { event: 'error', data: { error: 'busy', message: 'Lots of people are asking right now. Try again in a minute.' } })
    assert.equal((await status('10.0.1.1')).remaining, 10)
  })

  test('rag-chatbot failing (500, cut-off stream) is "unavailable" and not counted', async () => {
    rag.respond = () => ({ status: 500, events: [] })
    let events = parseSse(await (await ask('Does Martin lift weights?', { ip: '10.0.1.2' })).text())
    assert.equal(events.at(-1)!.data.error, 'unavailable')
    rag.respond = () => ({ events: [['token', { text: 'Martin li' }]] }) // ends without done
    events = parseSse(await (await ask('Does Martin lift weights?', { ip: '10.0.1.2' })).text())
    assert.equal(events.at(-1)!.data.error, 'unavailable')
    assert.equal((await status('10.0.1.2')).remaining, 10)
  })

  test('not ready: 503 without counting; available again once it is', async () => {
    rag.ready = false
    await chat.checkRag()
    assert.equal((await status('10.0.1.3')).available, false)
    assert.equal((await ask('Does Martin lift weights?', { ip: '10.0.1.3' })).status, 503)
    rag.ready = true
    await chat.checkRag()
    assert.equal((await status('10.0.1.3')).available, true)
    assert.equal((await status('10.0.1.3')).remaining, 10)
  })

  test('CHAT_UNLIMITED: past the daily limit, no 429, and status says unlimited', async () => {
    const url = `http://127.0.0.1:${(ragServer.address() as AddressInfo).port}`
    const cfg = { ...config, chat: { ...config.chat, dbPath: ':memory:', unlimited: true } }
    const open = new ChatService(cfg.chat, 's', { rag: new RagClient(url, KEY), log: () => {} })
    await open.checkRag()
    const openApp = createApp(createDeps(cfg, open))
    const headers = { 'Content-Type': 'application/json', Origin: 'http://localhost:8080', Host: 'localhost:8080', 'X-Forwarded-For': '10.0.2.1' }
    for (let i = 0; i < 12; i++) {
      const res = await openApp.request('/api/chat/ask', { method: 'POST', headers, body: JSON.stringify({ question: 'Does Martin lift?' }) })
      assert.equal(res.status, 200)
      assert.deepEqual(parseSse(await res.text()).at(-1), { event: 'done', data: { remaining: 10, limit: 10 } })
    }
    const body = (await (await openApp.request('/api/chat/status', { headers })).json()) as Record<string, unknown>
    assert.equal(body.unlimited, true)
    assert.equal(body.remaining, 10)
    // The normal app says it isn't.
    assert.equal((await status('10.0.2.1')).unlimited, false)
    open.stop()
  })

  test('a wrong key is refused by rag-chatbot and reported as unavailable', async () => {
    const wrong = new ChatService({ ...config.chat, dbPath: ':memory:' }, 's', {
      rag: new RagClient(`http://127.0.0.1:${(ragServer.address() as AddressInfo).port}`, 'nope'),
      log: () => {},
    })
    await wrong.checkRag()
    const events: unknown[] = []
    await wrong.ask({ ip: '1.2.3.4' }, 'Does Martin lift?', (e) => void events.push(e))
    assert.deepEqual(events.at(-1), { type: 'error', error: 'unavailable', message: "The assistant isn't available right now. Try again later." })
    wrong.stop()
  })
})

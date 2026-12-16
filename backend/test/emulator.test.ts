import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test } from 'node:test'
import { serve } from '@hono/node-server'
import { WebSocket, WebSocketServer } from 'ws'
import { createApp, createDeps } from '../src/app.ts'
import { config } from '../src/config.ts'
import { EmulatorStreams } from '../src/emulator/stream.ts'

// ---- a fake emulator orchestrator: records what the backend asks of it

const SECRET_ID = 'orchestrator-secret-session-id'
const fake = {
  busy: false,
  ended: false,
  creates: [] as string[], // X-Forwarded-For of each create
  deletes: 0,
  streamIps: [] as string[],
  received: [] as number[][],
  sockets: [] as WebSocket[],
}
const view = (state = 'ready') => ({
  id: SECRET_ID,
  state,
  gatewayPath: `/e/${SECRET_ID}`,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  heartbeatIntervalSeconds: 15,
})

const orchestrator = createServer((req, res) => {
  const send = (status: number, body?: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(body === undefined ? undefined : JSON.stringify(body))
  }
  if (req.method === 'POST' && req.url === '/api/sessions') {
    fake.creates.push(String(req.headers['x-forwarded-for']))
    return fake.busy ? send(503, { error: 'busy', message: 'All full.' }) : send(201, view())
  }
  if (req.method === 'POST' && req.url === `/api/sessions/${SECRET_ID}/heartbeat`) return fake.ended ? send(404, {}) : send(200, view())
  if (req.method === 'DELETE' && req.url === `/api/sessions/${SECRET_ID}`) {
    fake.deletes++
    fake.ended = true
    return send(204)
  }
  send(404, {})
})
const gateway = new WebSocketServer({ noServer: true })
orchestrator.on('upgrade', (req: IncomingMessage, socket, head) => {
  if (req.url !== `/e/${SECRET_ID}/api/v1/emulator/scrcpy` || fake.ended) {
    return socket.end('HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n')
  }
  gateway.handleUpgrade(req, socket, head, (ws) => {
    fake.streamIps.push(String(req.headers['x-forwarded-for']))
    fake.sockets.push(ws)
    ws.on('message', (m) => fake.received.push(Array.from(m as Buffer)))
    ws.send(Buffer.from([1, 2, 3]))
  })
})

// ---- the backend, on a real port (for the WebSocket)

let backend: Server
let base = ''
let streams: EmulatorStreams

before(async () => {
  orchestrator.listen(0, '127.0.0.1')
  await once(orchestrator, 'listening')
  const deps = createDeps({ ...config, orchestratorUrl: `http://127.0.0.1:${(orchestrator.address() as AddressInfo).port}` })
  streams = new EmulatorStreams(deps)
  backend = serve({ fetch: createApp(deps).fetch, port: 0, hostname: '127.0.0.1' }) as Server
  backend.on('upgrade', (req, socket, head) => streams.handleUpgrade(req, socket, head))
  await once(backend, 'listening')
  base = `http://127.0.0.1:${(backend.address() as AddressInfo).port}`
})

after(() => {
  streams.close()
  for (const ws of gateway.clients) ws.terminate()
  backend.close()
  orchestrator.close()
})

beforeEach(() => {
  Object.assign(fake, { busy: false, ended: false, creates: [], deletes: 0, streamIps: [], received: [], sockets: [] })
})

/** As the frontend's nginx calls it: the visitor's address appended to X-Forwarded-For. */
function api(method: string, path: string, cookie?: string) {
  return fetch(base + path, { method, headers: { 'X-Forwarded-For': '203.0.113.7', ...(cookie ? { Cookie: cookie } : {}) } })
}

async function startSession() {
  const res = await api('POST', '/api/emulator/session')
  assert.equal(res.status, 201)
  const cookie = res.headers.get('set-cookie')!.split(';')[0]
  return { res, cookie }
}

function openStream(cookie?: string, origin = base) {
  return new WebSocket(base.replace('http', 'ws') + '/api/emulator/stream', {
    headers: { Origin: origin, 'X-Forwarded-For': '203.0.113.7', ...(cookie ? { Cookie: cookie } : {}) },
  })
}

test('starting a session hides the orchestrator and sets an httpOnly cookie', async () => {
  const { res } = await startSession()
  const body = (await res.json()) as Record<string, unknown>
  assert.equal(body.state, 'ready')
  assert.equal(body.heartbeatIntervalSeconds, 15)
  assert.ok(!JSON.stringify(body).includes(SECRET_ID), 'no orchestrator session id')
  assert.equal(body.gatewayPath, undefined)
  assert.equal(body.id, undefined)
  const setCookie = res.headers.get('set-cookie')!
  assert.match(setCookie, /^emulator_session=[\w-]{32};/)
  assert.match(setCookie, /HttpOnly/)
  assert.match(setCookie, /SameSite=Strict/)
  assert.match(setCookie, /Path=\/api\/emulator/)
  assert.ok(!setCookie.includes(SECRET_ID))
  assert.deepEqual(fake.creates, ['203.0.113.7'], 'the orchestrator is told the visitor IP')
})

test('polling and starting again use the session the cookie names', async () => {
  const { cookie } = await startSession()
  const polled = await api('GET', '/api/emulator/session', cookie)
  assert.equal(polled.status, 200)
  assert.equal(((await polled.json()) as { state: string }).state, 'ready')
  assert.equal((await api('POST', '/api/emulator/session', cookie)).status, 200)
  assert.equal(fake.creates.length, 1, 'no second phone')
  assert.equal((await api('GET', '/api/emulator/session')).status, 404, 'no cookie, no session')
})

test('ending gives the phone back and forgets the session', async () => {
  const { cookie } = await startSession()
  const res = await api('POST', '/api/emulator/session/end', cookie)
  assert.equal(res.status, 204)
  assert.match(res.headers.get('set-cookie') ?? '', /emulator_session=;/)
  assert.equal(fake.deletes, 1)
  assert.equal((await api('GET', '/api/emulator/session', cookie)).status, 404)
})

test('a session the orchestrator dropped is reported gone', async () => {
  const { cookie } = await startSession()
  fake.ended = true
  assert.equal((await api('GET', '/api/emulator/session', cookie)).status, 404)
})

test('busy and unreachable answers', async () => {
  fake.busy = true
  const busy = await api('POST', '/api/emulator/session')
  assert.equal(busy.status, 503)
  assert.deepEqual(await busy.json(), { error: 'busy', message: 'All full.' })

  const deps = createDeps({ ...config, orchestratorUrl: 'http://127.0.0.1:9' })
  const down = await createApp(deps).request('/api/emulator/session', { method: 'POST' })
  assert.equal(down.status, 502)
  assert.equal(((await down.json()) as { error: string }).error, 'unavailable')
})

test('the stream relays video down and input up, and passes close codes on', async () => {
  const { cookie } = await startSession()
  const ws = openStream(cookie)
  const [first] = await once(ws, 'message')
  assert.deepEqual(Array.from(first as Buffer), [1, 2, 3])
  assert.deepEqual(fake.streamIps, ['203.0.113.7'])
  ws.send(Buffer.from([2, 0, 7]))
  await waitFor(() => fake.received.length === 1)
  assert.deepEqual(fake.received, [[2, 0, 7]])
  fake.sockets[0].close(4002, 'replaced by a newer stream')
  const [code] = await once(ws, 'close')
  assert.equal(code, 4002)
})

test('the stream needs the cookie and the site as origin', async () => {
  const noCookie = openStream()
  assert.match(String((await once(noCookie, 'error'))[0]), /401/)
  const { cookie } = await startSession()
  const otherSite = openStream(cookie, 'https://evil.example')
  assert.match(String((await once(otherSite, 'error'))[0]), /403/)
})

test('a session without a phone closes the stream as final (4001)', async () => {
  const { cookie } = await startSession()
  fake.ended = true // the orchestrator refuses the gateway
  const ws = openStream(cookie)
  const [code] = await once(ws, 'close')
  assert.equal(code, 4001)
})

async function waitFor(check: () => boolean, ms = 2000) {
  const deadline = Date.now() + ms
  while (!check()) {
    if (Date.now() > deadline) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 10))
  }
}

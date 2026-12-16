import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test as nodeTest } from 'node:test'
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose'
import { createApp, createDeps } from '../src/app.ts'
import { ChatService } from '../src/chat/service.ts'
import { config } from '../src/config.ts'

// TODO(linkedin-sign-in): sign-in is switched off (src/app.ts), so these tests are skipped. Bring them back with it:
// const test = nodeTest
const test = (name: string, fn: () => Promise<void> | void) => nodeTest(name, { skip: 'TODO(linkedin-sign-in): sign-in is switched off' }, fn)

// ---- a fake OpenID Connect provider standing in for LinkedIn

const CLIENT_ID = 'test-client'
let issuer = ''
let goodKey: CryptoKey // its public half is in the provider's JWKS
let goodPublicKey: CryptoKey
let otherKey: CryptoKey
const provider = {
  /** What the next token response's ID token looks like. */
  nonce: undefined as string | undefined, // undefined = echo the nonce from the authorization request
  signWith: 'good' as 'good' | 'other',
  lastNonce: '',
  tokenRequests: [] as URLSearchParams[],
}

const server: Server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', issuer)
  const json = (body: unknown, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (url.pathname === '/oauth/.well-known/openid-configuration') {
    return json({
      issuer: `${issuer}/oauth`,
      authorization_endpoint: `${issuer}/oauth/v2/authorization`,
      token_endpoint: `${issuer}/oauth/v2/accessToken`,
      jwks_uri: `${issuer}/oauth/jwks`,
    })
  }
  if (url.pathname === '/oauth/jwks') return json({ keys: [{ ...(await exportJWK(goodPublicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }] })
  if (url.pathname === '/oauth/v2/accessToken' && req.method === 'POST') {
    let body = ''
    for await (const chunk of req) body += chunk
    const form = new URLSearchParams(body)
    provider.tokenRequests.push(form)
    if (form.get('code') !== 'good-code' || form.get('client_secret') !== 'test-secret') return json({ error: 'invalid_grant' }, 400)
    const idToken = await new SignJWT({ nonce: provider.nonce ?? provider.lastNonce, name: 'Ada Recruiter' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(`${issuer}/oauth`)
      .setAudience(CLIENT_ID)
      .setSubject('li-member-42')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(provider.signWith === 'good' ? goodKey : otherKey)
    return json({ access_token: 'at', id_token: idToken })
  }
  json({ error: 'not found' }, 404)
})

let app: ReturnType<typeof createApp>

before(async () => {
  const good = await generateKeyPair('RS256', { extractable: true })
  goodKey = good.privateKey
  goodPublicKey = good.publicKey
  otherKey = (await generateKeyPair('RS256')).privateKey
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const cfg = {
    ...config,
    linkedin: { clientId: CLIENT_ID, clientSecret: 'test-secret', issuer: `${issuer}/oauth` },
    publicOrigin: 'http://localhost:8080',
  }
  const chat = new ChatService({ ...cfg.chat, dbPath: ':memory:' }, 'session-secret', { log: () => {} })
  app = createApp(createDeps(cfg, chat))
})

after(() => server.close())

beforeEach(() => {
  provider.nonce = undefined
  provider.signWith = 'good'
  provider.tokenRequests.length = 0
})

const cookiesFrom = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .filter((c) => !c.endsWith('='))
    .join('; ')

/** Starts a sign-in: returns LinkedIn's authorization URL and the login cookie. */
async function start() {
  const res = await app.request('/api/auth/linkedin')
  assert.equal(res.status, 302)
  const location = new URL(res.headers.get('location') ?? '')
  provider.lastNonce = location.searchParams.get('nonce') ?? ''
  return { location, cookie: cookiesFrom(res) }
}

const callback = (query: string, cookie: string) => app.request(`/api/auth/linkedin/callback?${query}`, { headers: { Cookie: cookie } })

test('redirects to LinkedIn with state, nonce, scopes and the callback URL', async () => {
  const { location, cookie } = await start()
  assert.equal(location.origin + location.pathname, `${issuer}/oauth/v2/authorization`)
  const p = location.searchParams
  assert.equal(p.get('response_type'), 'code')
  assert.equal(p.get('client_id'), CLIENT_ID)
  assert.equal(p.get('scope'), 'openid profile')
  assert.equal(p.get('redirect_uri'), 'http://localhost:8080/api/auth/linkedin/callback')
  assert.ok((p.get('state') ?? '').length >= 20)
  assert.ok((p.get('nonce') ?? '').length >= 20)
  assert.match(cookie, /^linkedin_login=/)
})

test('a good sign-in sets the user cookie, and the chat limit becomes 20', async () => {
  const { location, cookie } = await start()
  const res = await callback(`code=good-code&state=${location.searchParams.get('state')}`, cookie)
  assert.equal(res.status, 302)
  assert.equal(res.headers.get('location'), '/ask?signin=ok')
  const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('portfolio_user='))
  assert.ok(setCookie)
  assert.match(setCookie, /HttpOnly/)
  assert.match(setCookie, /SameSite=Lax/)
  assert.match(setCookie, /Path=\/api/)
  const user = setCookie.split(';')[0]

  const me = (await (await app.request('/api/auth/me', { headers: { Cookie: user } })).json()) as Record<string, unknown>
  assert.deepEqual(me, { signedIn: true, name: 'Ada Recruiter' })
  const status = (await (await app.request('/api/chat/status', { headers: { Cookie: user } })).json()) as Record<string, unknown>
  assert.equal(status.signedIn, true)
  assert.equal(status.limit, 20)
  assert.equal(status.remaining, 20)
  // The token request was made with the client secret, server to server.
  assert.equal(provider.tokenRequests[0].get('grant_type'), 'authorization_code')
})

test('a wrong state is rejected before the code is used', async () => {
  const { cookie } = await start()
  const res = await callback('code=good-code&state=forged', cookie)
  assert.equal(res.headers.get('location'), '/ask?signin=error')
  assert.equal(provider.tokenRequests.length, 0)
  assert.ok(!res.headers.getSetCookie().some((c) => c.startsWith('portfolio_user=') && !c.startsWith('portfolio_user=;')))
})

test('a callback without the login cookie is rejected', async () => {
  const { location } = await start()
  const res = await callback(`code=good-code&state=${location.searchParams.get('state')}`, '')
  assert.equal(res.headers.get('location'), '/ask?signin=error')
})

test('an ID token with the wrong nonce is rejected', async () => {
  const { location, cookie } = await start()
  provider.nonce = 'replayed-nonce'
  const res = await callback(`code=good-code&state=${location.searchParams.get('state')}`, cookie)
  assert.equal(res.headers.get('location'), '/ask?signin=error')
})

test('an ID token signed with another key is rejected', async () => {
  const { location, cookie } = await start()
  provider.signWith = 'other'
  const res = await callback(`code=good-code&state=${location.searchParams.get('state')}`, cookie)
  assert.equal(res.headers.get('location'), '/ask?signin=error')
})

test('declining on LinkedIn comes back as cancelled', async () => {
  const { location, cookie } = await start()
  const res = await callback(`error=user_cancelled_login&state=${location.searchParams.get('state')}`, cookie)
  assert.equal(res.headers.get('location'), '/ask?signin=cancelled')
})

test('a tampered user cookie is ignored', async () => {
  const { location, cookie } = await start()
  const res = await callback(`code=good-code&state=${location.searchParams.get('state')}`, cookie)
  const user = res.headers.getSetCookie().find((c) => c.startsWith('portfolio_user='))!.split(';')[0]
  const [body, mac] = user.slice('portfolio_user='.length).split('.')
  const forged = Buffer.from(JSON.stringify({ sub: 'someone-else', name: 'X', exp: Date.now() + 1e9 })).toString('base64url')
  for (const value of [`${forged}.${mac}`, `${body}.AAAA`]) {
    const me = (await (await app.request('/api/auth/me', { headers: { Cookie: `portfolio_user=${value}` } })).json()) as Record<string, unknown>
    assert.deepEqual(me, { signedIn: false })
  }
})

test('logout needs the site origin', async () => {
  assert.equal((await app.request('/api/auth/logout', { method: 'POST' })).status, 403)
  const res = await app.request('/api/auth/logout', { method: 'POST', headers: { Origin: 'http://localhost:8080', Host: 'localhost:8080' } })
  assert.equal(res.status, 204)
  assert.match(res.headers.getSetCookie().join(), /portfolio_user=;/)
})

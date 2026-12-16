import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

/**
 * "Sign In with LinkedIn using OpenID Connect": the authorization-code flow.
 *
 * 1. The browser is sent to LinkedIn's authorization endpoint with a random `state` (ties the callback to this
 *    browser, against login CSRF) and `nonce` (ties the ID token to this login, against replay), both kept in a
 *    short-lived signed cookie.
 * 2. LinkedIn sends it back to /api/auth/linkedin/callback with a one-time code.
 * 3. The backend exchanges the code (with the client secret, server to server) for an ID token, and verifies the
 *    token's signature against LinkedIn's published keys, its issuer, audience, expiry and nonce.
 *
 * Only the account's stable id (`sub`) and display name are kept. Endpoints and keys come from the issuer's
 * discovery document, so tests can point the issuer at a fake provider.
 */

export type LinkedInSettings = { clientId: string; clientSecret: string; issuer: string; redirectUri: string }
export type LinkedInUser = { sub: string; name: string }

type Discovery = { issuer: string; authorization_endpoint: string; token_endpoint: string; jwks_uri: string }

export class LinkedInAuth {
  private readonly s: LinkedInSettings
  private discovery?: Promise<Discovery>
  private keys?: JWTVerifyGetKey

  constructor(settings: LinkedInSettings) {
    this.s = settings
  }

  get enabled(): boolean {
    return !!(this.s.clientId && this.s.clientSecret)
  }

  private discover(): Promise<Discovery> {
    this.discovery ??= (async () => {
      const res = await fetch(`${this.s.issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(10_000) })
      if (!res.ok) throw new Error(`OpenID discovery failed: ${res.status}`)
      return (await res.json()) as Discovery
    })()
    // Don't keep a failure: try again next time.
    this.discovery.catch(() => (this.discovery = undefined))
    return this.discovery
  }

  async authorizationUrl(state: string, nonce: string): Promise<string> {
    const d = await this.discover()
    const url = new URL(d.authorization_endpoint)
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.s.clientId,
      redirect_uri: this.s.redirectUri,
      scope: 'openid profile',
      state,
      nonce,
    }).toString()
    return url.toString()
  }

  /** Exchanges the callback's code for a verified identity. Throws if anything doesn't check out. */
  async complete(code: string, nonce: string): Promise<LinkedInUser> {
    const d = await this.discover()
    const res = await fetch(d.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: this.s.clientId,
        client_secret: this.s.clientSecret,
        redirect_uri: this.s.redirectUri,
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) throw new Error(`token exchange failed: ${res.status}`)
    const { id_token } = (await res.json()) as { id_token?: string }
    if (!id_token) throw new Error('no ID token in the token response')

    this.keys ??= createRemoteJWKSet(new URL(d.jwks_uri))
    const { payload } = await jwtVerify(id_token, this.keys, { issuer: d.issuer, audience: this.s.clientId, algorithms: ['RS256'] })
    if (payload.nonce !== nonce) throw new Error('nonce mismatch')
    if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('no subject in the ID token')
    const name = typeof payload.name === 'string' ? payload.name : [payload.given_name, payload.family_name].filter((x) => typeof x === 'string').join(' ')
    return { sub: payload.sub, name: name || 'LinkedIn member' }
  }
}

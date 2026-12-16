import { randomBytes } from 'node:crypto'
import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Config } from '../config.ts'
import { sameOrigin } from '../origin.ts'
import type { LinkedInAuth } from './linkedin.ts'
import { sign, verify } from './signed.ts'

// TODO(linkedin-sign-in): not mounted for now (see src/app.ts); kept to switch back on.

/** Who is signed in: a signed cookie for the whole API. Lax, because it is set on LinkedIn's redirect back. */
export const USER_COOKIE = 'portfolio_user'
const LOGIN_COOKIE = 'linkedin_login'
const USER_TTL_MS = 30 * 24 * 3600_000
const LOGIN_TTL_MS = 10 * 60_000
/** Where visitors land after signing in (or failing to): the chat page. */
const RETURN_PATH = '/ask'

export type SignedInUser = { sub: string; name: string; exp: number }

export function currentUser(c: Context, secret: string): SignedInUser | null {
  return verify<SignedInUser>(getCookie(c, USER_COOKIE), secret)
}

type Deps = { config: Config; linkedin: LinkedInAuth; secret: () => string }

/**
 * Sign in with LinkedIn, under /api/auth:
 *
 *   GET  /linkedin           start: redirect to LinkedIn
 *   GET  /linkedin/callback  LinkedIn sends the visitor back here; sets the sign-in cookie
 *   GET  /me                 { signedIn, name? }
 *   POST /logout
 */
export function authRoutes({ config, linkedin, secret }: Deps) {
  const app = new Hono()
  const back = (c: Context, result: string) => c.redirect(`${RETURN_PATH}?signin=${result}`, 302)

  app.get('/linkedin', async (c) => {
    if (!linkedin.enabled) return back(c, 'unavailable')
    const state = randomBytes(18).toString('base64url')
    const nonce = randomBytes(18).toString('base64url')
    let url: string
    try {
      url = await linkedin.authorizationUrl(state, nonce)
    } catch (err) {
      console.warn('auth: LinkedIn unavailable:', (err as Error).message)
      return back(c, 'error')
    }
    setCookie(c, LOGIN_COOKIE, sign({ state, nonce, exp: Date.now() + LOGIN_TTL_MS }, secret()), {
      path: '/api/auth/linkedin',
      httpOnly: true,
      sameSite: 'Lax',
      secure: config.secureCookies,
      maxAge: LOGIN_TTL_MS / 1000,
    })
    return c.redirect(url, 302)
  })

  app.get('/linkedin/callback', async (c) => {
    const login = verify<{ state: string; nonce: string; exp: number }>(getCookie(c, LOGIN_COOKIE), secret())
    deleteCookie(c, LOGIN_COOKIE, { path: '/api/auth/linkedin' })
    if (c.req.query('error')) return back(c, 'cancelled') // e.g. the visitor said no
    const code = c.req.query('code')
    if (!login || !code || c.req.query('state') !== login.state) return back(c, 'error')
    try {
      const user = await linkedin.complete(code, login.nonce)
      setCookie(c, USER_COOKIE, sign({ sub: user.sub, name: user.name, exp: Date.now() + USER_TTL_MS }, secret()), {
        path: '/api',
        httpOnly: true,
        sameSite: 'Lax',
        secure: config.secureCookies,
        maxAge: USER_TTL_MS / 1000,
      })
      return back(c, 'ok')
    } catch (err) {
      console.warn('auth: LinkedIn sign-in failed:', (err as Error).message)
      return back(c, 'error')
    }
  })

  app.get('/me', (c) => {
    const user = currentUser(c, secret())
    return c.json(user ? { signedIn: true, name: user.name } : { signedIn: false })
  })

  app.post('/logout', (c) => {
    if (!sameOrigin(c)) return c.json({ error: 'forbidden' }, 403)
    deleteCookie(c, USER_COOKIE, { path: '/api' })
    return c.body(null, 204)
  })

  return app
}

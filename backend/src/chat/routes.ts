import { randomBytes } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { Hono, type Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { streamSSE } from 'hono/streaming'
// import { currentUser } from '../auth/routes.ts' // TODO(linkedin-sign-in)
import { clientIp } from '../clientIp.ts'
import type { Config } from '../config.ts'
import { sameOrigin } from '../origin.ts'
import type { Asker } from './quota.ts'
import type { ChatService } from './service.ts'

/** A random id per browser, for its daily question count and its conversation. */
export const VISITOR_COOKIE = 'chat_visitor'
const VISITOR_TTL_S = 7 * 24 * 3600
const MAX_QUESTION_CHARS = 500

type Deps = { config: Config; chat: ChatService }
// TODO(linkedin-sign-in): type Deps = { config: Config; chat: ChatService; linkedinEnabled: boolean }

/**
 * The chatbot, under /api/chat:
 *
 *   GET  /status   { available, limit, remaining, resetsAt, unlimited }
 *                  (TODO(linkedin-sign-in): also signedInLimit, signedIn, name?, linkedin)
 *   POST /ask      { question } → Server-Sent Events: queued*, token*, then done or error
 *                  429 { error: 'limit' | 'site', … } when the daily limit is used up
 *   POST /reset    start a new conversation
 *
 * How the answer was found (passages, scores) stays in the server's log: the browser gets only the answer.
 */
export function chatRoutes({ config, chat }: Deps) {
  const app = new Hono()

  const asker = (c: Context, create: boolean): Asker => {
    const incoming = (c.env as { incoming?: IncomingMessage } | undefined)?.incoming
    const ip = clientIp(c.req.header('x-forwarded-for'), incoming?.socket.remoteAddress, config.trustedProxyHops)
    // const user = currentUser(c, chat.secret()) // TODO(linkedin-sign-in)
    let visitorId = getCookie(c, VISITOR_COOKIE)
    if (visitorId && !/^[A-Za-z0-9_-]{24}$/.test(visitorId)) visitorId = undefined
    if (!visitorId && create) {
      visitorId = randomBytes(18).toString('base64url')
      setCookie(c, VISITOR_COOKIE, visitorId, {
        path: '/api/chat',
        httpOnly: true,
        sameSite: 'Strict',
        secure: config.secureCookies,
        maxAge: VISITOR_TTL_S,
      })
    }
    return { ip, visitorId } // TODO(linkedin-sign-in): userId: user?.sub
  }

  app.get('/status', (c) => {
    // const user = currentUser(c, chat.secret()) // TODO(linkedin-sign-in)
    const quota = chat.quota.status(asker(c, false))
    return c.json({
      available: chat.available,
      ...quota,
      // TODO(linkedin-sign-in):
      // signedInLimit: config.chat.signedInLimit,
      // signedIn: !!user,
      // name: user?.name,
      // linkedin: linkedinEnabled,
      unlimited: config.chat.unlimited,
    })
  })

  app.post('/ask', async (c) => {
    if (!sameOrigin(c)) return c.json({ error: 'forbidden' }, 403)
    const body = (await c.req.json().catch(() => null)) as { question?: unknown } | null
    const question = typeof body?.question === 'string' ? body.question.replace(/\s+/g, ' ').trim() : ''
    if (!question) return c.json({ error: 'bad request', message: 'Ask a question.' }, 400)
    if (question.length > MAX_QUESTION_CHARS) {
      return c.json({ error: 'bad request', message: `Keep it under ${MAX_QUESTION_CHARS} characters.` }, 400)
    }
    if (!chat.available) return c.json({ error: 'unavailable', message: "The assistant isn't available right now." }, 503)

    const who = asker(c, true)
    // Check the limit before opening the stream, so it can be a plain 429.
    const quota = chat.quota.status(who)
    if (quota.remaining <= 0) return c.json({ error: 'limit', ...quota }, 429)

    return streamSSE(c, async (stream) => {
      const abort = new AbortController()
      stream.onAbort(() => abort.abort())
      const result = await chat.ask(
        who,
        question,
        (e) => {
          if (stream.aborted) return
          const { type, ...data } = e
          return stream.writeSSE({ event: type, data: JSON.stringify(data) })
        },
        abort.signal,
      )
      if (!result.ok) {
        const message =
          result.reason === 'limit'
            ? "You've used today's questions."
            : result.reason === 'site'
              ? 'The assistant has answered all it can for today. Try again tomorrow.'
              : "The assistant isn't available right now."
        await stream.writeSSE({ event: 'error', data: JSON.stringify({ error: result.reason, message, ...result.quota }) })
      }
    })
  })

  app.post('/reset', (c) => {
    if (!sameOrigin(c)) return c.json({ error: 'forbidden' }, 403)
    chat.forget(asker(c, false))
    return c.body(null, 204)
  })

  return app
}

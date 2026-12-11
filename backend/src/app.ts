import { Hono } from 'hono'

/**
 * The HTTP API. Every route lives under /api: the frontend's nginx forwards /api/ here (and the Vite dev
 * server does the same in development), so the browser only ever talks to the site's own origin.
 */
export function createApp() {
  const app = new Hono().basePath('/api')

  app.get('/health', (c) => c.json({ status: 'ok' }))

  app.notFound((c) => c.json({ error: 'not found' }, 404))
  app.onError((err, c) => {
    console.error('request failed', c.req.method, c.req.path, err)
    return c.json({ error: 'internal error' }, 500)
  })

  return app
}

import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { config } from './config.ts'

const server = serve({ fetch: createApp().fetch, port: config.port }, (info) => {
  console.log(`backend listening on :${info.port}`)
})

// `docker stop` sends SIGTERM: finish in-flight requests, then exit.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), 10_000).unref()
  })
}

import type { Server } from 'node:http'
import { serve } from '@hono/node-server'
import { createApp, createDeps } from './app.ts'
import { config } from './config.ts'
import { EmulatorStreams } from './emulator/stream.ts'

const deps = createDeps(config)
const streams = new EmulatorStreams(deps)

const server = serve({ fetch: createApp(deps).fetch, port: config.port }, (info) => {
  console.log(`backend listening on :${info.port}`)
}) as Server
// WebSockets: the emulator's stream (everything else is plain HTTP, handled by Hono).
server.on('upgrade', (req, socket, head) => streams.handleUpgrade(req, socket, head))

// `docker stop` sends SIGTERM: finish in-flight requests, then exit.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    streams.close()
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), 10_000).unref()
  })
}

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
// The chat keeps checking whether rag-chatbot is ready, in the background: the rest of the API works meanwhile,
// and the chat reports itself unavailable until it is.
deps.chat.start().catch((err) => console.error('chat: failed to start:', err))
// WebSockets: the emulator's stream (everything else is plain HTTP, handled by Hono).
server.on('upgrade', (req, socket, head) => streams.handleUpgrade(req, socket, head))

// `docker stop` sends SIGTERM: finish in-flight requests, then exit.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    streams.close()
    deps.chat.stop()
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), 10_000).unref()
  })
}

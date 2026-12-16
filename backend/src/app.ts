import { Hono } from 'hono'
// TODO(linkedin-sign-in): "Sign in with LinkedIn" is switched off for now. Its code (src/auth/) is kept but not
// mounted: uncomment every TODO(linkedin-sign-in) block (here, chat/routes.ts, the frontend's features/chat and its
// tests) to bring it back, and restore it in the privacy notice (frontend/src/features/legal/LegalPage.tsx).
// import { LinkedInAuth } from './auth/linkedin.ts'
// import { authRoutes } from './auth/routes.ts'
import { chatRoutes } from './chat/routes.ts'
import { ChatService } from './chat/service.ts'
import { config as defaultConfig, type Config } from './config.ts'
import { Orchestrator, OrchestratorError } from './emulator/orchestrator.ts'
import { emulatorRoutes } from './emulator/routes.ts'
import { EmulatorSessions } from './emulator/sessions.ts'

export type AppDeps = {
  config: Config
  orchestrator: Orchestrator
  sessions: EmulatorSessions
  chat: ChatService
  // linkedin: LinkedInAuth // TODO(linkedin-sign-in)
}

export function createDeps(config: Config = defaultConfig, chat?: ChatService): AppDeps {
  return {
    config,
    orchestrator: new Orchestrator(config.orchestratorUrl),
    sessions: new EmulatorSessions(),
    chat: chat ?? new ChatService(config.chat, config.sessionSecret),
    // TODO(linkedin-sign-in):
    // linkedin: new LinkedInAuth({ ...config.linkedin, redirectUri: `${config.publicOrigin}/api/auth/linkedin/callback` }),
  }
}

/**
 * The HTTP API. Every route lives under /api: the frontend's nginx forwards /api/ here (and the Vite dev
 * server does the same in development), so the browser only ever talks to the site's own origin.
 */
export function createApp(deps: AppDeps = createDeps()) {
  const app = new Hono().basePath('/api')
  // const secret = () => deps.chat.secret() // TODO(linkedin-sign-in)

  app.get('/health', (c) => c.json({ status: 'ok' }))
  app.route('/emulator', emulatorRoutes(deps))
  app.route('/chat', chatRoutes({ config: deps.config, chat: deps.chat }))
  // TODO(linkedin-sign-in):
  // app.route('/chat', chatRoutes({ config: deps.config, chat: deps.chat, linkedinEnabled: deps.linkedin.enabled }))
  // app.route('/auth', authRoutes({ config: deps.config, linkedin: deps.linkedin, secret }))

  app.notFound((c) => c.json({ error: 'not found' }, 404))
  app.onError((err, c) => {
    if (err instanceof OrchestratorError) {
      console.warn('emulator: orchestrator unavailable:', err.message)
      return c.json({ error: 'unavailable', message: 'The emulator is not available right now.' }, 502)
    }
    console.error('request failed', c.req.method, c.req.path, err)
    return c.json({ error: 'internal error' }, 500)
  })

  return app
}

import { Hono } from 'hono'
import { config as defaultConfig, type Config } from './config.ts'
import { Orchestrator, OrchestratorError } from './emulator/orchestrator.ts'
import { emulatorRoutes } from './emulator/routes.ts'
import { EmulatorSessions } from './emulator/sessions.ts'

export type AppDeps = { config: Config; orchestrator: Orchestrator; sessions: EmulatorSessions }

export function createDeps(config: Config = defaultConfig): AppDeps {
  return { config, orchestrator: new Orchestrator(config.orchestratorUrl), sessions: new EmulatorSessions() }
}

/**
 * The HTTP API. Every route lives under /api: the frontend's nginx forwards /api/ here (and the Vite dev
 * server does the same in development), so the browser only ever talks to the site's own origin.
 */
export function createApp(deps: AppDeps = createDeps()) {
  const app = new Hono().basePath('/api')

  app.get('/health', (c) => c.json({ status: 'ok' }))
  app.route('/emulator', emulatorRoutes(deps))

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

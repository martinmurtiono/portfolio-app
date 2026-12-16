import { defineConfig, devices } from '@playwright/test'

// Browser tests for the site and the live app demo. The backend's emulator API is mocked in every test
// (e2e/mock-emulator-api.ts), so nothing but this app's dev server is needed.
//
//   npm run test:e2e                              # headless
//   npm run test:e2e -- --headed --workers=1      # watch it, one test (one window) at a time
//   npm run test:e2e -- --ui                      # Playwright's UI: pick tests, step through them
//   PW_CHANNEL=chrome npm run test:e2e            # the installed Google Chrome instead of Playwright's Chromium:
//                                                 # still headless (add --headed), in fresh windows with a
//                                                 # temporary profile, never your open Chrome

const PORT = Number(process.env.PW_PORT ?? 5199)
const channel = process.env.PW_CHANNEL || undefined

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, channel } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel } },
  ],
  webServer: {
    // A separate port so a dev server you already have running doesn't get in the way.
    command: `npm run dev -- --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})

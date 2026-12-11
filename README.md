# portfolio-app

My portfolio site, as an npm workspaces monorepo:

| Folder | What it is |
| --- | --- |
| [`frontend/`](frontend) | The site: React 19 + TypeScript, built with Vite and served by nginx in production. Includes the live Android demo of GorillaLifts. |
| [`backend/`](backend) | The API, under `/api`: Node 24 + [Hono](https://hono.dev). Only nginx can reach it; it isn't published on the host. |

```
browser ──▶ nginx (frontend container, :8080)
              ├── /            the built React app
              ├── /api/        ──▶ backend (compose network only)
              └── /emulator/   ──▶ ../emulator-orchestrator (live Android demo)
```

## Frontend layout

```
frontend/src/
  main.tsx, App.tsx     entry point; App composes the pages, navigation and the demo dialog
  content.ts            everything the site says (profile, projects, experience, skills): edit this
  components/           small shared components (Icon)
  lib/                  plain helpers (formatting, reduced-motion check)
  styles/global.css     fonts, colours, base styles
  features/
    navigation/         page-to-page navigation: context, usePageNavigation, usePageGestures, CommandBar, Tabs
    hero/               the intro: ASCII rain (asciiEngine), dot grid background, Hero
    sections/           Projects, Experience, Skills pages
    demo/               the live Android demo: DemoScreen, its /try/<slug> route, and the orchestrator clients
```

Each feature keeps its components, hooks and CSS together. `features/demo/emulatorSession.ts` and
`scrcpyPlayer.ts` are copies of `../emulator-orchestrator/client/`: keep them identical.

## Develop

```sh
npm install        # once, at the root: installs both workspaces
npm run dev        # backend on :3000 (restarts on change) + Vite on :5173 (proxies /api and /emulator)
```

Other root scripts: `npm run build` (type-checks and builds both), `npm run lint`, `npm test` (backend unit
tests), `npm run test:e2e` (browser tests, below). Run one workspace's script with `-w`, e.g.
`npm run dev -w frontend`.

## Run in Docker

```sh
docker compose up --build -d    # frontend (container portfolio-app) on :8080, plus the backend
docker compose ps
```

Override the port with `PORT=…`. The backend reads `backend/.env` if it exists.

## Tests

**Backend:** `npm test` runs `backend/test/*.test.ts` with Node's test runner, against the app in memory.

**Frontend:** browser tests for the site and the live app demo, with [Playwright](https://playwright.dev). The
emulator orchestrator is mocked (`frontend/e2e/mock-orchestrator.ts`), so they need no Docker, emulator or
network: the API is answered from scripted session states, and the stream WebSocket plays a few seconds of real
scrcpy video recorded from the emulator (`frontend/e2e/fixtures/phone.scrcpy`). Decoding, clicks, taps, the wheel
and typing all go through the real player, and the tests check the exact messages the phone gets.

```sh
npx playwright install chromium          # once
npm run test:e2e                         # starts its own dev server on :5199; desktop and mobile (Pixel 7)
npm run test:e2e -- --headed             # watch it
npm run test:e2e -- -g "session states" --project=desktop
PW_CHANNEL=chrome npm run test:e2e       # use the installed Google Chrome
npx playwright show-trace frontend/test-results/<test>/trace.zip   # after a failure
```

Needs Node 24 or newer.

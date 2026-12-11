# portfolio-app

My portfolio site, as an npm workspaces monorepo:

| Folder | What it is |
| --- | --- |
| [`frontend/`](frontend) | The site: React 19 + TypeScript, built with Vite and served by nginx in production. Includes the live Android demo of GorillaLifts. |
| [`backend/`](backend) | The API, under `/api`: Node 24 + [Hono](https://hono.dev). Only nginx can reach it; it isn't published on the host. |

```
browser ──▶ nginx (frontend container, :8080)
              ├── /            the built React app
              └── /api/        ──▶ backend (compose network only)
                                     └── /api/emulator/… ──▶ ../emulator-orchestrator (live Android demos)
```

**The Android emulator for the live demos goes through the backend.** The browser only ever sees `/api/emulator`:

| | |
| --- | --- |
| `POST /api/emulator/session` | Get a phone (or the one this visitor already has): `queued`, `starting` or `ready`; `503` when everything is busy. |
| `GET /api/emulator/session` | Its state now; also keeps it alive. `404` once it's gone. |
| `POST /api/emulator/session/end` | Give it back (also `DELETE /api/emulator/session`; the POST works with `sendBeacon`). |
| `WS /api/emulator/stream` | The phone's screen and input: scrcpy packets, relayed as they are. |

The session is an httpOnly, `SameSite=Strict` cookie holding a random token. The backend maps it to the
orchestrator's session, so the orchestrator's address, API and session ids never reach the browser. The stream also
checks that it is opened from the site itself. Video is still decoded in the browser (WebCodecs), from the relayed
stream.

Backend settings (`backend/.env`, or the compose environment):

| Setting | |
| --- | --- |
| `ORCHESTRATOR_URL` | Where the orchestrator's API is. Default `http://localhost:8090`; in compose `http://host.docker.internal:8090`. Set the orchestrator's `TRUSTED_PROXY_HOPS=1`: the backend tells it each visitor's IP. |
| `TRUSTED_PROXY_HOPS` | Proxies in front of the backend that append to `X-Forwarded-For` (default 1: nginx, or Vite in development). Add one for each proxy in front of nginx, e.g. `2` behind Nginx Proxy Manager. |
| `SECURE_COOKIES` | `true` once the site is served over HTTPS. |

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
    demo/               "Try it out": the demo dialog (DemoScreen) and its /try/<slug> route
    emulator/           what an Android demo runs on: the session client (emulatorSession.ts, talks to
                        /api/emulator), the stream player (scrcpyPlayer.ts) and the phone's status texts
```

Each feature keeps its components, hooks and CSS together. `scrcpyPlayer.ts` speaks the same scrcpy protocol
version as the orchestrator's scrcpy server (and its `client/scrcpyPlayer.ts`): update them together.

## Develop

```sh
npm install        # once, at the root: installs both workspaces
npm run dev        # backend on :3000 (restarts on change) + Vite on :5173 (proxies /api, WebSockets included)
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

**Backend:** `npm test` runs `backend/test/*.test.ts` with Node's test runner. The demo tests run the backend
on a real port against a fake orchestrator (HTTP and WebSocket), and check that the browser never sees the
orchestrator's ids, the cookie, the visitor IP passed on, and the stream relayed both ways with its close codes.

**Frontend:** browser tests for the site and the live app demo, with [Playwright](https://playwright.dev). The
backend's emulator API is mocked (`frontend/e2e/mock-emulator-api.ts`), so they need no backend, Docker, phones or
network: `/api/emulator/session` is answered from scripted session states, and the stream WebSocket plays a few seconds of real
scrcpy video recorded from the emulator (`frontend/e2e/fixtures/phone.scrcpy`). Decoding, clicks, taps, the wheel
and typing all go through the real player, and the tests check the exact messages the phone gets.

```sh
npx playwright install chromium          # once
npm run test:e2e                         # starts its own dev server on :5199; desktop and mobile (Pixel 7)
npm run test:e2e -- --headed --workers=1   # watch it, one test (one window) at a time
npm run test:e2e -- --ui                 # Playwright's UI: pick tests and step through them
npm run test:e2e -- -g "session states" --project=desktop
PW_CHANNEL=chrome npm run test:e2e       # the installed Google Chrome (still headless: add --headed; new windows, temporary profile)
npx playwright show-trace frontend/test-results/<test>/trace.zip   # after a failure
```

Needs Node 24 or newer.

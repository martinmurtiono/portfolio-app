# portfolio-app

My portfolio site, as an npm workspaces monorepo:

| Folder | What it is |
| --- | --- |
| [`frontend/`](frontend) | The site: React 19 + TypeScript, built with Vite and served by nginx in production. Includes the live Android demo of GorillaLifts and the "Ask" chatbot. |
| [`backend/`](backend) | The API, under `/api`: Node 24 + [Hono](https://hono.dev). Only nginx can reach it; it isn't published on the host. |

```
browser ──▶ nginx (frontend container, :8080)
              ├── /            the built React app
              └── /api/        ──▶ backend (compose network only)
                                     ├── /api/emulator/… ──▶ ../emulator-orchestrator (live Android demos)
                                     ├── /api/chat/…     ──▶ ../rag-chatbot (RAG: bge-small, bge-reranker, Qwen2.5-3B; llama.cpp, GPU)
                                     └── /api/auth/…     ──▶ LinkedIn (OpenID Connect sign-in; switched off for now)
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

Backend settings go in `backend/.env` (git-ignored): copy [`backend/.env.example`](backend/.env.example), which lists
every one with its default. Both `npm run dev` and the Docker container read it. In Docker, `docker-compose.yml` sets
`PORT`, `CHAT_DB_PATH`, `ORCHESTRATOR_URL` and `RAG_URL` itself, and those win; pass the last two on the command
line to change them (`RAG_URL=… docker compose up -d`).

| Setting | |
| --- | --- |
| `ORCHESTRATOR_URL` | Where the orchestrator's API is. Default `http://localhost:8090`; in compose `http://host.docker.internal:8090`. Set the orchestrator's `TRUSTED_PROXY_HOPS=1`: the backend tells it each visitor's IP. |
| `TRUSTED_PROXY_HOPS` | Proxies in front of the backend that append to `X-Forwarded-For` (default 1: nginx, or Vite in development). Add one for each proxy in front of nginx, e.g. `2` behind Nginx Proxy Manager. |
| `SECURE_COOKIES` | `true` once the site is served over HTTPS. |

## Ask: the chatbot

The "Ask" page (and the floating `>_ Ask about me` button) answers visitors' questions about me from my own
documents, with **retrieval-augmented generation (RAG)**, all running on this machine: no hosted AI API.

The answering lives in its own service, [`../rag-chatbot`](../rag-chatbot) (Python/FastAPI, with its three models,
BAAI/bge-small-en-v1.5, BAAI/bge-reranker-v2-m3 and Qwen2.5-3B-Instruct, in llama.cpp on the GPU), which holds the documents and the models. This backend is the part visitors talk to: it decides
**who may ask and how often**, keeps each visitor's conversation, and relays the answer.

```
browser ─▶ /api/chat/ask ─▶ backend: same-origin check, quota (10/day anonymous, 20/day with LinkedIn),
                                     conversation so far (last 2 turns, kept server-side)
                         ─▶ rag-chatbot POST /v1/answer { question, history }   (Bearer RAG_API_KEY)
                              hybrid retrieval (bge-small dense + BM25, RRF) ─▶ reranking + relevance gate
                              (bge-reranker-v2-m3)
                              ─▶ grounded prompt ─▶ Qwen2.5-3B-Instruct (llama.cpp, GPU) ─▶ streamed tokens
                         ◀─ SSE: queued*, token*, done (questions left) | error
```

The browser gets only the answer and its question count. How it was found (passages, ranks, similarities, timings) is
logged by rag-chatbot (`docker logs rag-chatbot | grep '"event": "answer"'`); the backend logs one `chat.ask` line
per question (outcome, time; no question text, no IPs). The backend polls rag-chatbot's `/health` every 5 s and
reports the chat unavailable until it says `ready`.

| | |
| --- | --- |
| `GET /api/chat/status` | `{ available, limit, remaining, resetsAt, signedInLimit, signedIn, name?, linkedin }` |
| `POST /api/chat/ask` | `{ question }` (≤ 500 characters) → SSE: `queued` (others ahead), `token`…, then `done` (questions left) or `error` (`busy`, `unavailable`). `429` when today's questions are used up. Same-origin only. |
| `POST /api/chat/reset` | Start a new conversation. |
| `GET /api/auth/linkedin` | Sign in with LinkedIn; it sends the visitor back to `/ask?signin=ok` (or `cancelled`, `error`). |
| `GET /api/auth/me`, `POST /api/auth/logout` | Who is signed in; sign out. |

**Limits.** Anonymous visitors are counted per browser (an httpOnly cookie) *and* per IP (stored only as an HMAC), so
clearing cookies doesn't reset them; LinkedIn members per account. Every question counts, off-topic ones too; one
that fails on rag-chatbot's side (busy, unreachable, error) is given back. Days start at midnight in
`CHAT_TIMEZONE`. The GPU answers one question at a time; rag-chatbot queues a few (visitors are told their place)
and turns the rest away as `busy`.

**Documents, models, tuning:** all in rag-chatbot; see its README. Run it before this compose project
(`cd ../rag-chatbot && docker compose up -d --build`), and put the same key in both places: `API_KEY` in
`../rag-chatbot/.env`, `RAG_API_KEY` in `backend/.env`.

> **Switched off for now.** LinkedIn sign-in is commented out as a to-do: its routes aren't mounted, the Ask page
> and the privacy notice don't mention it, and its tests are skipped. Search the code for `TODO(linkedin-sign-in)` to
> bring it back. Everything below describes it as it will be.

**LinkedIn sign-in** ("Sign In with LinkedIn using OpenID Connect"): create an app at
[linkedin.com/developers](https://www.linkedin.com/developers/apps) (it must be linked to a LinkedIn company page),
add the product *Sign In with LinkedIn using OpenID Connect*, and under *Auth* add the redirect URL
`http://localhost:8080/api/auth/linkedin/callback` (later your real domain's). Put its client id and secret in
`backend/.env`. The backend checks `state` (login CSRF), `nonce` (replay), and the ID token's signature (LinkedIn's
JWKS), issuer, audience and expiry, and keeps only the member's id and name, in a signed httpOnly cookie. Without
credentials the sign-in link is hidden.

| Setting | |
| --- | --- |
| `PUBLIC_ORIGIN` | The site's address as visitors see it (default `http://localhost:8080`); the LinkedIn redirect URL is built from it. |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | The LinkedIn app's credentials (keep them in `backend/.env`). |
| `SESSION_SECRET` | Signs cookies and hashes IPs. Unset: one is generated and kept in the chat database. |
| `CHAT_ANON_LIMIT`, `CHAT_SIGNED_IN_LIMIT` | Questions a day: 5 and 20. |
| `CHAT_DAILY_CAP` | Questions a day for the whole site (500). |
| `CHAT_TIMEZONE` | When the day starts (`America/Chicago`). |
| `CHAT_UNLIMITED` | `true`: no question limits at all and nothing counted; the Ask page says "testing mode". For QA and testing only, never on the public site (the backend logs a warning at startup). Set it in `backend/.env`, then `docker compose up -d backend`. |
| `RAG_URL` | rag-chatbot (compose: `http://host.docker.internal:8095`; dev: `http://localhost:8095`). |
| `RAG_API_KEY` | rag-chatbot's `API_KEY` (keep it in `backend/.env`). |
| `RAG_TIMEOUT_SECONDS` | Longest a question may take, queue included (180). |
| `CHAT_DB_PATH` | The SQLite file with the question counts (compose: `/data/chat.db` in the `chat-data` volume). |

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
    chat/               the Ask page (AskSection, useChat, chatApi: talks to /api/chat and /api/auth) and the
                        floating "Ask about me" button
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

The chat needs rag-chatbot running on this host (see *Ask: the chatbot*); without it the rest of the site works
and the Ask page says the assistant is offline.

Override the port with `PORT=…`. The backend reads `backend/.env` if it exists (see `backend/.env.example`).

## Tests

**Backend:** `npm test` runs `backend/test/*.test.ts` with Node's test runner. The demo tests run the backend
on a real port against a fake orchestrator (HTTP and WebSocket), and check that the browser never sees the
orchestrator's ids, the cookie, the visitor IP passed on, and the stream relayed both ways with its close codes.
The chat tests (`chat.test.ts`) cover the question limits (per browser, per IP, signed in, day rollover across
DST, site cap, refunds) and the API end to end against a fake rag-chatbot: the key and the server-kept history are
sent, only answers and counts reach the browser, canned replies aren't remembered, 429, busy/broken/not-ready
answers are passed on and not counted. Retrieval and generation are tested in rag-chatbot. `auth.test.ts` runs the LinkedIn flow against a fake OpenID provider: good sign-in, wrong state,
missing cookie, wrong nonce, foreign signature, cancelled, tampered cookie.

**Frontend:** browser tests for the site and the live app demo, with [Playwright](https://playwright.dev). The
backend's emulator API is mocked (`frontend/e2e/mock-emulator-api.ts`), so they need no backend, Docker, phones or
network (the chat API is mocked too, `frontend/e2e/mock-chat-api.ts`): `/api/emulator/session` is answered from scripted session states, and the stream WebSocket plays a few seconds of real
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

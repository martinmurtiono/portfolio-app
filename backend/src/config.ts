/** Settings from the environment, read once at startup. Fails fast on bad values. */

import { fileURLToPath } from 'node:url'

function str(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback
}

function int(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer, got "${raw}"`)
  return n
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase()
  if (!raw) return fallback
  return ['1', 'true', 'yes', 'on'].includes(raw)
}

export const config = {
  port: int('PORT', 3000),
  /**
   * The emulator orchestrator (../../emulator-orchestrator), which runs the phones for the live demos. Only the
   * backend talks to it: browsers see /api/emulator/… and never its address, API or session ids.
   */
  orchestratorUrl: str('ORCHESTRATOR_URL', 'http://localhost:8090').replace(/\/+$/, ''),
  /**
   * Reverse proxies in front of the backend that append to X-Forwarded-For, so the visitor's own IP can be found:
   * 1 for the frontend's nginx (or the Vite dev server); one more for each proxy in front of that, such as
   * Nginx Proxy Manager.
   */
  trustedProxyHops: int('TRUSTED_PROXY_HOPS', 1),
  /** Marks the site's cookies Secure: set this once the site is served over HTTPS. */
  secureCookies: bool('SECURE_COOKIES', false),
  /** Where the site is served from, as visitors see it. LinkedIn sends them back to PUBLIC_ORIGIN/api/auth/linkedin/callback. */
  publicOrigin: str('PUBLIC_ORIGIN', 'http://localhost:8080').replace(/\/+$/, ''),
  /**
   * Signs the sign-in cookie and hashes visitors' IPs for the question limit. Unset: one is generated and kept
   * in the chat database, so it survives restarts.
   */
  sessionSecret: str('SESSION_SECRET', ''),

  chat: {
    /**
     * rag-chatbot (../../rag-chatbot), which answers the questions: documents, retrieval and the LLM live there.
     * This backend decides who may ask and how often, and keeps each visitor's conversation.
     */
    ragUrl: str('RAG_URL', 'http://localhost:8095').replace(/\/+$/, ''),
    /** rag-chatbot's API_KEY (every question is sent with it). */
    ragApiKey: str('RAG_API_KEY', ''),
    /** Longest a question may take, waiting in rag-chatbot's queue included. */
    ragTimeoutSeconds: int('RAG_TIMEOUT_SECONDS', 180),
    /** SQLite: the question counts (and a generated secret, if SESSION_SECRET is unset). */
    dbPath: str('CHAT_DB_PATH', fileURLToPath(new URL('../data/chat.db', import.meta.url))),
    /** Questions a day: anonymous visitors (per browser and per IP), and visitors signed in with LinkedIn. */
    anonLimit: int('CHAT_ANON_LIMIT', 10),
    signedInLimit: int('CHAT_SIGNED_IN_LIMIT', 20),
    /** Questions a day for the whole site. */
    dailyCap: int('CHAT_DAILY_CAP', 500),
    /**
     * For QA and testing only: no question limits at all (per visitor, signed in, or site-wide), and nothing counted.
     * Never set this on the public site.
     */
    unlimited: bool('CHAT_UNLIMITED', false),
    /** The day (for the limits above) starts at midnight here. */
    timezone: str('CHAT_TIMEZONE', 'America/Chicago'),
  },

  // TODO(linkedin-sign-in): read but unused while sign-in is switched off (src/app.ts).
  linkedin: {
    clientId: str('LINKEDIN_CLIENT_ID', ''),
    clientSecret: str('LINKEDIN_CLIENT_SECRET', ''),
    /** The OpenID Connect issuer; its discovery document gives the endpoints and signing keys. */
    issuer: str('LINKEDIN_ISSUER', 'https://www.linkedin.com/oauth').replace(/\/+$/, ''),
  },
}

export type Config = typeof config

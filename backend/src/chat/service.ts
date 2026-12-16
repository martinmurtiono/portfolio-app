import { randomBytes } from 'node:crypto'
import type { Config } from '../config.ts'
import { Quota, type Asker, type QuotaStatus } from './quota.ts'
import { RagClient, type Rag, type Turn } from './rag.ts'
import { ChatStore } from './store.ts'

export type ChatEvent =
  | { type: 'queued'; ahead: number }
  | { type: 'token'; text: string }
  | { type: 'done'; remaining: number; limit: number }
  | { type: 'error'; error: 'busy' | 'unavailable'; message: string }

export type AskResult = { ok: true } | { ok: false; reason: 'limit' | 'site' | 'unavailable'; quota?: QuotaStatus }

type Settings = Config['chat']
type Overrides = { rag?: Rag; log?: (msg: string) => void }

const HISTORY_TURNS = 2
const HISTORY_TTL_MS = 60 * 60_000
const UNAVAILABLE = "The assistant isn't available right now. Try again later."

/**
 * The chatbot, as this site offers it: who may ask and how often (quota), and each visitor's conversation.
 * The answers come from rag-chatbot (retrieval over Martin's documents, then Qwen2.5-3B-Instruct on the GPU),
 * which keeps no visitor state: the conversation so far goes with every question.
 *
 * Nothing is opened until it's needed (`start()`, or the first quota/secret lookup), so creating the app in tests
 * costs nothing.
 */
export class ChatService {
  private readonly settings: Settings
  private readonly configuredSecret: string
  private readonly rag: Rag
  private readonly log: (msg: string) => void
  private storeInstance?: ChatStore
  private quotaInstance?: Quota
  private ragReady = false
  private poller?: NodeJS.Timeout
  private history = new Map<string, { turns: Turn[]; at: number }>()

  constructor(settings: Settings, sessionSecret: string, overrides: Overrides = {}) {
    this.settings = settings
    this.configuredSecret = sessionSecret
    this.rag = overrides.rag ?? new RagClient(settings.ragUrl, settings.ragApiKey, { timeoutSeconds: settings.ragTimeoutSeconds })
    this.log = overrides.log ?? ((msg) => console.log(msg))
  }

  get store(): ChatStore {
    this.storeInstance ??= new ChatStore(this.settings.dbPath)
    return this.storeInstance
  }

  /** Signs cookies and hashes IPs: SESSION_SECRET, or one generated once and kept in the database. */
  secret(): string {
    if (this.configuredSecret) return this.configuredSecret
    let s = this.store.getMeta('secret')
    if (!s) {
      s = randomBytes(32).toString('base64url')
      this.store.setMeta('secret', s)
    }
    return s
  }

  get quota(): Quota {
    this.quotaInstance ??= new Quota(this.store, this.settings, this.secret())
    return this.quotaInstance
  }

  /** rag-chatbot is up and ready to answer (as of the last check, a few seconds ago at most). */
  get available(): boolean {
    return this.ragReady
  }

  /** Keeps checking whether rag-chatbot is ready. Resolves after the first check. */
  async start() {
    if (this.settings.unlimited) this.log('chat: CHAT_UNLIMITED is on: no question limits, nothing counted (QA/testing only; never on the public site)')
    if (!this.settings.ragApiKey) this.log('chat: RAG_API_KEY is not set: rag-chatbot will refuse every question')
    await this.checkRag()
    this.poller = setInterval(() => void this.checkRag(), 5000)
    this.poller.unref()
  }

  stop() {
    clearInterval(this.poller)
    this.storeInstance?.close()
  }

  async checkRag() {
    const ready = await this.rag.ready()
    if (ready !== this.ragReady) this.log(ready ? `chat: rag-chatbot ready at ${this.settings.ragUrl}` : `chat: rag-chatbot not ready at ${this.settings.ragUrl}`)
    this.ragReady = ready
  }

  private historyFor(key: string): Turn[] {
    const h = this.history.get(key)
    if (!h || Date.now() - h.at > HISTORY_TTL_MS) return []
    return h.turns
  }

  private remember(key: string, turn: Turn) {
    const turns = [...this.historyFor(key), turn].slice(-HISTORY_TURNS)
    this.history.set(key, { turns, at: Date.now() })
    if (this.history.size > 10_000) {
      for (const [k, v] of this.history) if (Date.now() - v.at > HISTORY_TTL_MS) this.history.delete(k)
    }
  }

  /** Ends the asker's conversation: the next question starts fresh. */
  forget(asker: Asker) {
    this.history.delete(conversationKey(asker))
  }

  /**
   * Answers one question, streaming events through `emit`. The conversation so far is kept here (per visitor,
   * last two turns), not sent by the browser, so nobody can put words in the assistant's mouth.
   */
  async ask(asker: Asker, question: string, emit: (e: ChatEvent) => void | Promise<void>, signal?: AbortSignal): Promise<AskResult> {
    if (!this.available) return { ok: false, reason: 'unavailable' }
    const quota = this.quota.consume(asker)
    if (!quota.ok) return { ok: false, reason: quota.reason, quota }

    const key = conversationKey(asker)
    const started = performance.now()
    const logLine: Record<string, unknown> = { event: 'chat.ask', signedIn: !!asker.userId }
    const finish = (outcome: string, extra: Record<string, unknown> = {}) =>
      this.log(JSON.stringify({ ...logLine, outcome, ...extra, totalMs: Math.round(performance.now() - started) }))

    try {
      for await (const e of this.rag.answer(question, this.historyFor(key), signal)) {
        if (e.type === 'queued' || e.type === 'token') {
          await emit(e)
        } else if (e.type === 'done') {
          // Only real answers are remembered: a canned reply adds nothing a follow-up could refer to.
          if (e.outcome === 'answered' && e.answer) this.remember(key, { question, answer: e.answer })
          await emit({ type: 'done', remaining: quota.remaining, limit: quota.limit })
          finish(e.outcome)
          return { ok: true }
        } else {
          quota.refund()
          await emit({ type: 'error', error: e.error === 'busy' ? 'busy' : 'unavailable', message: e.message || UNAVAILABLE })
          finish(e.error)
          return { ok: true }
        }
      }
      throw new Error('stream ended without an answer')
    } catch (err) {
      if (signal?.aborted) {
        finish('aborted')
        return { ok: true }
      }
      quota.refund()
      finish('rag-error', { error: (err as Error).message })
      void this.checkRag()
      await emit({ type: 'error', error: 'unavailable', message: UNAVAILABLE })
      return { ok: true }
    }
  }
}

function conversationKey(a: Asker): string {
  return a.userId ? `user:${a.userId}` : `visitor:${a.visitorId ?? a.ip}`
}

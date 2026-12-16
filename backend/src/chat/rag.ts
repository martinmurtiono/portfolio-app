/**
 * The client for rag-chatbot (../../rag-chatbot), the service that answers the questions: it holds the documents,
 * the retrieval models and the LLM. This backend only decides who may ask and how often, and keeps each visitor's
 * conversation; it sends the conversation so far with every question.
 *
 *   GET  /health      { ready, … }                          polled to know whether the chat is available
 *   POST /v1/answer   { question, history } → Server-Sent Events: queued*, token*, then done or error
 *
 * Every /v1 call carries `Authorization: Bearer RAG_API_KEY`.
 */

export type Turn = { question: string; answer: string }

export type RagEvent =
  | { type: 'queued'; ahead: number }
  | { type: 'token'; text: string }
  | { type: 'done'; outcome: string; answer?: string }
  | { type: 'error'; error: 'busy' | 'unavailable'; message: string }

/** rag-chatbot could not be reached, or answered with something other than a stream. */
export class RagUnavailableError extends Error {}

export interface Rag {
  ready(): Promise<boolean>
  answer(question: string, history: Turn[], signal?: AbortSignal): AsyncGenerator<RagEvent>
}

export class RagClient implements Rag {
  private readonly url: string
  private readonly apiKey: string
  private readonly timeoutMs: number

  constructor(url: string, apiKey: string, { timeoutSeconds = 180 } = {}) {
    this.url = url
    this.apiKey = apiKey
    this.timeoutMs = timeoutSeconds * 1000
  }

  /** Whether it can answer now: models loaded, documents indexed, LLM warmed up. */
  async ready(): Promise<boolean> {
    try {
      const res = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(3000) })
      if (!res.ok) return false
      return ((await res.json()) as { ready?: unknown }).ready === true
    } catch {
      return false
    }
  }

  async *answer(question: string, history: Turn[], signal?: AbortSignal): AsyncGenerator<RagEvent> {
    const signals = [AbortSignal.timeout(this.timeoutMs), ...(signal ? [signal] : [])]
    let res: Response
    try {
      res = await fetch(`${this.url}/v1/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({ question, history }),
        signal: AbortSignal.any(signals),
      })
    } catch (err) {
      if (signal?.aborted) throw err
      throw new RagUnavailableError(`rag-chatbot unreachable: ${(err as Error).message}`)
    }
    if (!res.ok || !res.body) {
      await res.body?.cancel()
      throw new RagUnavailableError(`rag-chatbot returned ${res.status}`)
    }

    // Server-sent events: "event: name" and "data: {json}" lines, a blank line after each event.
    const decoder = new TextDecoder()
    let buffer = ''
    let event = 'message'
    try {
      for await (const bytes of res.body) {
        buffer += decoder.decode(bytes, { stream: true })
        let newline: number
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).replace(/\r$/, '')
          buffer = buffer.slice(newline + 1)
          if (line.startsWith('event:')) event = line.slice(6).trim()
          else if (line.startsWith('data:')) {
            let data: Record<string, unknown>
            try {
              data = JSON.parse(line.slice(5))
            } catch {
              continue
            }
            if (['queued', 'token', 'done', 'error'].includes(event)) yield { type: event, ...data } as RagEvent
          } else if (line === '') event = 'message'
        }
      }
    } catch (err) {
      if (signal?.aborted) throw err
      throw new RagUnavailableError(`rag-chatbot stream broke: ${(err as Error).message}`)
    }
  }
}

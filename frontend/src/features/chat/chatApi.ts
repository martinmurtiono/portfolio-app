/**
 * The chatbot's API (backend/src/chat/routes.ts; TODO(linkedin-sign-in): and backend/src/auth/routes.ts). The browser only ever gets
 * the answer and its own question count: how the answer was found stays on the server.
 */

export type ChatStatus = {
  available: boolean
  limit: number
  remaining: number
  resetsAt: string
  // TODO(linkedin-sign-in):
  // /** The daily limit after signing in with LinkedIn. */
  // signedInLimit: number
  // signedIn: boolean
  // name?: string
  // /** "Sign in with LinkedIn" is set up on the server. */
  // linkedin: boolean
  /** The server has no question limits (CHAT_UNLIMITED, for QA and testing). */
  unlimited?: boolean
}

export type AskEvent =
  | { type: 'queued'; ahead: number }
  | { type: 'token'; text: string }
  | { type: 'done'; remaining: number; limit: number }
  | { type: 'error'; error: string; message: string; remaining?: number; resetsAt?: string }

export class ChatHttpError extends Error {
  readonly status: number
  readonly body: { error?: string; message?: string; remaining?: number; resetsAt?: string }
  constructor(status: number, body: ChatHttpError['body']) {
    super(body.message ?? `HTTP ${status}`)
    this.status = status
    this.body = body
  }
}

// export const SIGN_IN_URL = '/api/auth/linkedin' // TODO(linkedin-sign-in)

export async function fetchStatus(signal?: AbortSignal): Promise<ChatStatus> {
  const res = await fetch('/api/chat/status', { signal })
  if (!res.ok) throw new ChatHttpError(res.status, await res.json().catch(() => ({})))
  return res.json()
}

/** Asks a question; yields the answer's events as they stream in (Server-Sent Events over a POST). */
export async function* ask(question: string, signal?: AbortSignal): AsyncGenerator<AskEvent> {
  const res = await fetch('/api/chat/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
    signal,
  })
  if (!res.ok || !res.body) throw new ChatHttpError(res.status, await res.json().catch(() => ({})))

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    let end: number
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)
      let type = 'message'
      const data: string[] = []
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) type = line.slice(6).trim()
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
      }
      if (!data.length) continue
      try {
        yield { type, ...JSON.parse(data.join('\n')) } as AskEvent
      } catch {
        // not ours: ignore
      }
    }
  }
}

export async function resetConversation(): Promise<void> {
  await fetch('/api/chat/reset', { method: 'POST' })
}

// TODO(linkedin-sign-in):
// export async function signOut(): Promise<void> {
//   await fetch('/api/auth/logout', { method: 'POST' })
// }

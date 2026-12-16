import { useCallback, useEffect, useRef, useState } from 'react'
import { ask, ChatHttpError, fetchStatus, resetConversation, type ChatStatus } from './chatApi'
// import { signOut as apiSignOut } from './chatApi' // TODO(linkedin-sign-in)

export type Exchange = {
  id: number
  question: string
  answer: string
  /** waiting: sent, nothing back yet; queued: others are ahead; streaming: the answer is arriving. */
  state: 'waiting' | 'queued' | 'streaming' | 'done' | 'error'
  ahead?: number
  error?: string
}

/** The chat: the visitor's questions and the streamed answers, plus how many questions they have left today. */
export function useChat() {
  const [status, setStatus] = useState<ChatStatus | null>(null)
  const [statusFailed, setStatusFailed] = useState(false)
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const busy = exchanges.some((e) => e.state === 'waiting' || e.state === 'queued' || e.state === 'streaming')
  const abortRef = useRef<AbortController | null>(null)
  const nextId = useRef(1)

  const refresh = useCallback(async () => {
    try {
      setStatus(await fetchStatus())
      setStatusFailed(false)
    } catch {
      setStatusFailed(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
    return () => abortRef.current?.abort()
  }, [refresh])

  // The chat may still be starting up (models loading, LLM warming up): check again now and then.
  useEffect(() => {
    if (status?.available !== false && !statusFailed) return
    const timer = window.setInterval(() => void refresh(), 15_000)
    return () => window.clearInterval(timer)
  }, [status?.available, statusFailed, refresh])

  const update = (id: number, change: Partial<Exchange> | ((e: Exchange) => Partial<Exchange>)) =>
    setExchanges((list) => list.map((e) => (e.id === id ? { ...e, ...(typeof change === 'function' ? change(e) : change) } : e)))

  const send = useCallback(
    async (question: string) => {
      const q = question.trim()
      if (!q || busy) return
      const id = nextId.current++
      setExchanges((list) => [...list, { id, question: q, answer: '', state: 'waiting' }])
      const controller = new AbortController()
      abortRef.current = controller
      try {
        for await (const event of ask(q, controller.signal)) {
          if (event.type === 'queued') update(id, { state: 'queued', ahead: event.ahead })
          else if (event.type === 'token') update(id, (e) => ({ state: 'streaming', answer: e.answer + event.text }))
          else if (event.type === 'done') {
            update(id, { state: 'done' })
            setStatus((s) => (s ? { ...s, remaining: event.remaining, limit: event.limit } : s))
          } else if (event.type === 'error') {
            update(id, { state: 'error', error: event.message })
            if (event.error === 'limit') setStatus((s) => (s ? { ...s, remaining: 0 } : s))
          }
        }
        // The stream ended without a verdict (connection dropped).
        update(id, (e) => (e.state === 'done' || e.state === 'error' ? {} : { state: 'error', error: 'The connection was lost. Try again.' }))
      } catch (err) {
        if (controller.signal.aborted) return
        let message = "Couldn't reach the assistant. Try again in a moment."
        if (err instanceof ChatHttpError) {
          if (err.status === 429) {
            message = "You've used today's questions."
            setStatus((s) => (s ? { ...s, remaining: 0, resetsAt: err.body.resetsAt ?? s.resetsAt } : s))
          } else if (err.body.message) {
            message = err.body.message
          }
          if (err.status === 503) setStatus((s) => (s ? { ...s, available: false } : s))
        }
        update(id, { state: 'error', error: message })
      }
    },
    [busy],
  )

  const reset = useCallback(async () => {
    abortRef.current?.abort()
    setExchanges([])
    await resetConversation().catch(() => {})
  }, [])

  // TODO(linkedin-sign-in):
  // const signOut = useCallback(async () => {
  //   await apiSignOut().catch(() => {})
  //   setExchanges([])
  //   await refresh()
  // }, [refresh])

  return { status, statusFailed, exchanges, busy, send, reset } // TODO(linkedin-sign-in): signOut
}

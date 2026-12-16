import { useEffect, useRef, useState, type FormEvent } from 'react'
import { suggestedQuestions } from '../../content'
// TODO(linkedin-sign-in): "Sign in with LinkedIn" is switched off for now (backend/src/app.ts). Uncomment every
// TODO(linkedin-sign-in) block in this folder to bring it back.
// import { Icon } from '../../components/Icon'
// import { signInResult } from './askRoute'
// import { SIGN_IN_URL } from './chatApi'
import type { ChatStatus } from './chatApi'
import { useChat, type Exchange } from './useChat'
import './chat.css'

const MAX_CHARS = 500

// TODO(linkedin-sign-in):
// const SIGN_IN_NOTICES: Record<string, string> = {
//   ok: 'Signed in with LinkedIn.',
//   cancelled: 'LinkedIn sign-in was cancelled.',
//   error: "LinkedIn sign-in didn't work. Try again later.",
//   unavailable: "LinkedIn sign-in isn't available right now.",
// }

/** The "Ask" page: a chatbot that answers questions about Martin from his own documents. */
export function AskSection() {
  const { status, statusFailed, exchanges, busy, send, reset } = useChat()
  const [draft, setDraft] = useState('')
  // TODO(linkedin-sign-in): the notice after coming back from LinkedIn (its only use).
  // const [notice, setNotice] = useState(signInResult ? SIGN_IN_NOTICES[signInResult] : '')
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const canAsk = !!status?.available && status.remaining > 0 && !busy

  // Keep the newest text, the question box and the count below it in view as the answer streams in.
  const last = exchanges.at(-1)
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'nearest' })
  }, [exchanges.length, last?.answer, last?.state])

  const submit = (question: string) => {
    if (!canAsk || !question.trim()) return
    // setNotice('') // TODO(linkedin-sign-in)
    setDraft('')
    void send(question)
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit(draft)
  }

  // Focus stays in the box for the next question once the answer is in.
  useEffect(() => {
    if (!busy && exchanges.length) inputRef.current?.focus({ preventScroll: true })
  }, [busy, exchanges.length])

  return (
    <div className="chat">
      <p className="chat__intro">
        Ask about Martin's experience, projects, skills or what he does outside work. Answers are written from his resume
        and bio by a small language model running on his own server.
      </p>
      <p className="chat__privacy">
        Questions are logged, without your name or IP address, to improve the answers: please don't include personal
        details. <a href="/privacy">Privacy notice</a>
      </p>

      {/* TODO(linkedin-sign-in):
      {notice && (
        <p className="chat__notice" role="status">
          {notice}
        </p>
      )} */}

      <ol className="chat__log" aria-live="polite" aria-busy={busy}>
        {exchanges.map((e) => (
          <ExchangeView key={e.id} exchange={e} />
        ))}
      </ol>

      {exchanges.length === 0 && (
        <ul className="chat__suggestions" aria-label="Suggested questions">
          {suggestedQuestions.map((q) => (
            <li key={q}>
              <button type="button" className="chat__suggestion" disabled={!canAsk} onClick={() => submit(q)}>
                {q}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="chat__form" onSubmit={onSubmit}>
        <label htmlFor="chat-question" className="visually-hidden">
          Your question about Martin
        </label>
        <span className="chat__prompt" aria-hidden="true">
          &gt;
        </span>
        <input
          ref={inputRef}
          id="chat-question"
          className="chat__input"
          type="text"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={MAX_CHARS}
          placeholder={status && status.available && status.remaining <= 0 ? 'No questions left today' : canAsk || busy ? 'Ask about Martin…' : ''}
          value={draft}
          disabled={!status?.available || status.remaining <= 0}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="chat__send" disabled={!canAsk || !draft.trim()}>
          Ask
        </button>
      </form>

      <div ref={bottomRef} className="chat__footer">
        <QuotaLine status={status} failed={statusFailed} />
        {/* TODO(linkedin-sign-in): <QuotaLine status={status} failed={statusFailed} onSignOut={() => void signOut()} /> */}
        {exchanges.length > 0 && !busy && (
          <button type="button" className="chat__link" onClick={() => void reset()}>
            New conversation
          </button>
        )}
      </div>
    </div>
  )
}

function ExchangeView({ exchange: e }: { exchange: Exchange }) {
  const pending = e.state === 'waiting' || e.state === 'queued'
  return (
    <li className="chat__exchange">
      <p className="chat__q">
        <span className="chat__prompt" aria-hidden="true">
          ~ $
        </span>{' '}
        <span className="visually-hidden">You asked: </span>
        {e.question}
      </p>
      <div className={`chat__a${e.state === 'error' ? ' is-error' : ''}`}>
        {pending && (
          <p className="chat__pending">
            {e.state === 'queued' && e.ahead ? `Waiting for ${e.ahead} other question${e.ahead === 1 ? '' : 's'}…` : 'Thinking…'}
            <span className="chat__caret" aria-hidden="true" />
          </p>
        )}
        {e.answer && (
          <p>
            {e.answer}
            {e.state === 'streaming' && <span className="chat__caret" aria-hidden="true" />}
          </p>
        )}
        {e.state === 'error' && <p className="chat__error">{e.error}</p>}
      </div>
    </li>
  )
}

function resetTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

// TODO(linkedin-sign-in): also takes onSignOut: () => void
function QuotaLine({ status, failed }: { status: ChatStatus | null; failed: boolean }) {
  if (!status) return <p className="chat__quota">{failed ? "The assistant can't be reached right now." : 'Connecting…'}</p>
  if (!status.available) return <p className="chat__quota">The assistant is offline right now. Check back in a little while.</p>

  // TODO(linkedin-sign-in):
  // const signIn = status.linkedin && !status.signedIn && !status.unlimited && (
  //   <a className="chat__signin" href={SIGN_IN_URL}>
  //     <Icon name="linkedin" size={14} />
  //     Sign in with LinkedIn for {status.signedInLimit} a day
  //   </a>
  // )
  const used = status.remaining <= 0
  return (
    <p className="chat__quota">
      {/* TODO(linkedin-sign-in):
      {status.signedIn && (
        <>
          Signed in as {status.name}
          <span className="chat__dot" aria-hidden="true">
            ·
          </span>
        </>
      )} */}
      {status.unlimited ? (
        <span>Unlimited questions (testing mode)</span>
      ) : used ? (
        <span className="chat__used">
          You've used today's {status.limit} questions. More at {resetTime(status.resetsAt)}.
        </span>
      ) : (
        <span>
          {status.remaining} of {status.limit} question{status.limit === 1 ? '' : 's'} left today
        </span>
      )}
      {/* TODO(linkedin-sign-in):
      {signIn && (
        <>
          <span className="chat__dot" aria-hidden="true">
            ·
          </span>
          {signIn}
        </>
      )}
      {status.signedIn && (
        <>
          <span className="chat__dot" aria-hidden="true">
            ·
          </span>
          <button type="button" className="chat__link" onClick={onSignOut}>
            Sign out
          </button>
        </>
      )} */}
    </p>
  )
}

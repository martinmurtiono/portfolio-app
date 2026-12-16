import { formatTime } from '../../lib/format'
import type { EmulatorSessionState } from './emulatorSession'
import type { PlayerState } from './scrcpyPlayer'

type Props = {
  session: EmulatorSessionState
  stream: PlayerState
  /** Ready, but no frame arrived in time. */
  stuck: boolean
  onRetry: () => void
}

/** What the phone's screen says while there's nothing to show: waiting in line, booting, connecting, or what went wrong. */
export function EmulatorStatus({ session, stream, stuck, onRetry }: Props) {
  switch (session.state) {
    case 'connecting':
      return <p>Finding you a phone…</p>
    case 'queued':
      return (
        <p>
          You're #{session.position} in line
          {session.estimatedWaitSeconds ? <>, about {formatTime(session.estimatedWaitSeconds)}</> : null}.
        </p>
      )
    case 'starting':
      return (
        <p>
          Booting your phone…
          {session.estimatedWaitSeconds ? <> (about {formatTime(session.estimatedWaitSeconds)})</> : null}
        </p>
      )
    case 'ready':
      if (stream.state === 'failed' || stuck)
        return (
          <>
            <p className="is-error">{stream.state === 'failed' ? stream.reason : "The phone is running, but its video isn't reaching your browser."}</p>
            <button type="button" onClick={onRetry}>
              Try again
            </button>
          </>
        )
      return <p>Connecting video…</p>
    case 'busy':
      return <p>{session.message}</p>
    case 'ended':
      return (
        <>
          <p>{endMessages[session.reason] ?? 'This session has ended.'}</p>
          <button type="button" onClick={onRetry}>
            Start a new session
          </button>
        </>
      )
    case 'error':
      return (
        <>
          <p>{session.message}</p>
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        </>
      )
  }
}

const endMessages: Record<string, string> = {
  expired: "Time's up.",
  inactive: 'Session ended after being idle.',
  boot_failed: "The phone didn't start.",
  emulator_exited: 'The phone stopped unexpectedly.',
  shutdown: 'The demo server is restarting.',
}

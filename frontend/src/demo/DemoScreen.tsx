import { useEffect, useRef, useState } from 'react'
import type { Project } from '../content'
import { EmulatorSession, type EmulatorSessionState } from './emulatorSession'
import { ScrcpyPlayer, type PlayerState } from './scrcpyPlayer'
import './demo.css'

/** Where the emulator orchestrator is served from (nginx in production, the Vite proxy in development). */
const API_BASE = '/emulator'
/** How long to wait for the first video frame before offering a retry. */
const VIDEO_TIMEOUT_MS = 15_000

/** Full-screen page that borrows an emulator from the orchestrator and shows it inside a phone frame. */
export default function DemoScreen({ project, onClose }: { project: Project; onClose: () => void }) {
  const [session, setSession] = useState<EmulatorSessionState>({ state: 'connecting' })
  const [stream, setStream] = useState<PlayerState>({ state: 'connecting' })
  const [stuck, setStuck] = useState(false) // ready, but no frame after VIDEO_TIMEOUT_MS
  const [attempt, setAttempt] = useState(0) // bump to ask for a new session
  const player = useRef<ScrcpyPlayer | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const retry = () => {
    setStream({ state: 'connecting' })
    setStuck(false)
    setAttempt((n) => n + 1)
  }

  useEffect(() => {
    const s = new EmulatorSession(API_BASE, setSession)
    // Deferred so React's StrictMode mount → unmount → mount in development doesn't ask for two emulators.
    const t = setTimeout(() => void s.start(), 0)
    return () => {
      clearTimeout(t)
      s.end() // frees the emulator for the next visitor
    }
  }, [attempt])

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      // Escape closes the demo (the player leaves it alone; every other key typed on the phone goes to it).
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const uri = session.state === 'ready' ? session.uri : null
  // Once the phone is ready, stream it onto the canvas.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!uri || !canvas) return
    const p = new ScrcpyPlayer(canvas, uri, setStream)
    player.current = p
    return () => {
      p.close()
      player.current = null
    }
  }, [uri])

  const ready = session.state === 'ready'
  const showing = ready && stream.state === 'playing'
  // Give up on the first frame after a while, and offer a retry.
  useEffect(() => {
    if (!ready || showing) return
    const id = setTimeout(() => setStuck(true), VIDEO_TIMEOUT_MS)
    return () => clearTimeout(id)
  }, [ready, showing, attempt])
  const remaining = useCountdown(ready ? session.expiresAt : null)

  return (
    <div className="demo" role="dialog" aria-modal="true" aria-labelledby="demo-title">
      <header className="demo__bar">
        <button ref={closeRef} type="button" className="demo__close" onClick={onClose}>
          <span aria-hidden="true">← </span>cd ~/projects
        </button>
        <div className="demo__title">
          <h2 id="demo-title">{project.name}</h2>
          <p>
            Live Android emulator
            {ready && remaining !== null && <span className="demo__timer"> · {formatTime(remaining)} left</span>}
          </p>
        </div>
      </header>

      <div className="demo__stage">
        <div className="demo__phone-area">
        <div className="phone">
          <span className="phone__btn phone__btn--power" aria-hidden="true" />
          <span className="phone__btn phone__btn--vol" aria-hidden="true" />
          <div className="phone__screen">
            <canvas
              ref={canvasRef}
              className="phone__display"
              tabIndex={0}
              aria-label={`${project.name} running on an Android phone. Click or tap to use it; typing goes to the phone.`}
              hidden={!showing}
            />
            {!showing && (
              <div className="phone__status" aria-live="polite">
                <StatusText session={session} stream={stream} stuck={stuck} onRetry={retry} />
              </div>
            )}
            <span className="phone__camera" aria-hidden="true" />
          </div>
        </div>
        </div>

        <div className="demo__controls">
          <button type="button" disabled={!showing} onClick={() => player.current?.back()}>
            <span aria-hidden="true">◁ </span>Back
          </button>
          <p>Click or tap to use the phone. It's yours alone and is wiped when you leave.</p>
        </div>
      </div>
    </div>
  )
}

function StatusText({
  session,
  stream,
  stuck,
  onRetry,
}: {
  session: EmulatorSessionState
  stream: PlayerState
  stuck: boolean
  onRetry: () => void
}) {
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

/** Seconds until `until`, updated every second; null when there is no deadline. */
function useCountdown(until: Date | null): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!until) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [until])
  return until ? Math.max(0, Math.round((until.getTime() - now) / 1000)) : null
}

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return `${m}:${s}`
}

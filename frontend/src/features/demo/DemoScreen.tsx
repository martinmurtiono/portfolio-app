import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Project } from '../../content'
import { formatTime } from '../../lib/format'
import { DemoStatus } from './DemoStatus'
import { EmulatorSession, type EmulatorSessionState } from './emulatorSession'
import { ScrcpyPlayer, type PlayerState } from './scrcpyPlayer'
import { useCountdown } from './useCountdown'
import './demo.css'

/** Where the emulator orchestrator is served from (nginx in production, the Vite proxy in development). */
const API_BASE = '/emulator'
/** How long to wait for the first video frame before offering a retry. */
const VIDEO_TIMEOUT_MS = 15_000

type Props = {
  project: Project
  onClose: () => void
}

/** Full-screen page that borrows an emulator from the orchestrator and shows it inside a phone frame. */
export default function DemoScreen({ project, onClose }: Props) {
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

  // Focus starts on the close button, as in any dialog.
  useEffect(() => {
    closeRef.current?.focus()
  }, [])

  // Escape closes the demo (the player leaves it alone; every other key typed on the phone goes to it).
  const onEscape = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
  })
  useEffect(() => {
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [])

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
                <DemoStatus session={session} stream={stream} stuck={stuck} onRetry={retry} />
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

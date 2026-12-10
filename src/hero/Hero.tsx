import { useEffect, useRef, useState } from 'react'
import { profile } from '../content'
import { AsciiEngine } from './asciiEngine'
import './hero.css'

export function Hero() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const nameRef = useRef<HTMLHeadingElement>(null)
  const engineRef = useRef<AsciiEngine | null>(null)
  const [nameShown, setNameShown] = useState(false)
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current!
    const engine = new AsciiEngine({
      canvas,
      nameEl: nameRef.current!,
      instant: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      onNameShow: () => setNameShown(true),
      onDone: () => setRevealed(true),
    })
    engineRef.current = engine
    engine.start()

    // Any key skips the intro (as does a click on the hero).
    const skip = () => engine.skip()
    window.addEventListener('keydown', skip)
    return () => {
      window.removeEventListener('keydown', skip)
      engine.destroy()
    }
  }, [])

  return (
    <header
      className={`hero${nameShown ? ' is-name-shown' : ''}${revealed ? ' is-revealed' : ''}`}
      onClick={() => engineRef.current?.skip()}
    >
      <div className="hero__content">
        <h1 ref={nameRef} className="hero__name">
          <span>{profile.firstName}</span> <span>{profile.lastName}</span>
        </h1>

        <div className="hero__info" aria-hidden={!revealed}>
          <p className="hero__meta">
            <span className="hero__role">{profile.role}</span>
            <span className="hero__sep" aria-hidden="true">
              /
            </span>
            <span className="hero__location">{profile.location}</span>
          </p>
          <p className="hero__bio">{profile.bio}</p>
          <ul className="hero__links">
            {profile.links.map((link) => (
              <li key={link.href}>
                <a href={link.href} target="_blank" rel="noreferrer" tabIndex={revealed ? 0 : -1}>
                  <span aria-hidden="true">[ </span>
                  {link.label}
                  <span aria-hidden="true"> ]</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <canvas ref={canvasRef} className="hero__canvas" aria-hidden="true" />
    </header>
  )
}

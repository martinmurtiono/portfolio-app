import { useEffect, useRef, useState } from 'react'
import { pages, profile } from '../content'
import { Icon } from '../Icon'
import { AsciiEngine } from './asciiEngine'
import { CommandBar, Tabs, useNav } from '../nav/nav'
import { DotGrid } from './DotGrid'
import './hero.css'

type Props = {
  onRevealed: () => void // the intro has finished; the page can be navigated
}

export function Hero({ onRevealed }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const nameRef = useRef<HTMLHeadingElement>(null)
  const engineRef = useRef<AsciiEngine | null>(null)
  const { page } = useNav()
  const [nameShown, setNameShown] = useState(false)
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current!
    const engine = new AsciiEngine({
      canvas,
      nameEl: nameRef.current!,
      instant: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      onNameShow: () => setNameShown(true),
      onDone: () => {
        setRevealed(true)
        onRevealed()
      },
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the intro runs once
  }, [])

  const focusable = revealed ? 0 : -1

  return (
    <header
      className={`hero${nameShown ? ' is-name-shown' : ''}${revealed ? ' is-revealed' : ''}`}
      onClick={() => engineRef.current?.skip()}
    >
      <DotGrid visible={revealed && page === 0} />

      <nav className="hero__nav" aria-label="Elsewhere" aria-hidden={!revealed}>
        {profile.links.map((link) => (
          <a key={link.href} href={link.href} target="_blank" rel="noreferrer" tabIndex={focusable}>
            <Icon name={link.icon} />
            <span>{link.label}</span>
          </a>
        ))}
      </nav>

      <div className="hero__content">
        <h1 ref={nameRef} className="hero__name" tabIndex={-1} data-page-focus>
          <span>{profile.firstName}</span> <span>{profile.lastName}</span>
        </h1>

        <div className="hero__info" aria-hidden={!revealed}>
          {/* Frosted panel keeps the bio legible over the dot grid. */}
          <div className="hero__panel">
            <p className="hero__meta">
              <span className="hero__role">{profile.role}</span>
              <span className="hero__sep" aria-hidden="true">
                /
              </span>
              <span className="hero__location">{profile.location}</span>
            </p>
            <p className="hero__bio">{profile.bio}</p>
          </div>

          <CommandBar />
        </div>
      </div>

      <div className="hero__bottom" aria-hidden={!revealed}>
        <Tabs from={1} to={pages.length} dir="down" focusable={revealed} />
      </div>

      <canvas ref={canvasRef} className="hero__canvas" aria-hidden="true" />
    </header>
  )
}

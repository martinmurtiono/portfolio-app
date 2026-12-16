import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Icon } from '../../components/Icon'
import { pages, profile } from '../../content'
import { prefersReducedMotion } from '../../lib/motion'
import { SiteFooter } from '../legal/SiteFooter'
import { CommandBar } from '../navigation/CommandBar'
import { useNavState } from '../navigation/NavContext'
import { Tabs } from '../navigation/Tabs'
import { AsciiEngine } from './asciiEngine'
import { DotGrid } from './DotGrid'
import './hero.css'

type Props = {
  /** The intro has finished; the site can be navigated. */
  onRevealed: () => void
}

export function Hero({ onRevealed }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const nameRef = useRef<HTMLHeadingElement>(null)
  const engineRef = useRef<AsciiEngine | null>(null)
  const { page } = useNavState()
  const [nameShown, setNameShown] = useState(false)
  const [revealed, setRevealed] = useState(false)

  const finish = useEffectEvent(() => {
    setRevealed(true)
    onRevealed()
  })

  // The intro runs once, on mount.
  useEffect(() => {
    const engine = new AsciiEngine({
      canvas: canvasRef.current!,
      nameEl: nameRef.current!,
      instant: prefersReducedMotion(),
      onNameShow: () => setNameShown(true),
      onDone: finish,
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

  const focusable = revealed ? 0 : -1

  return (
    <header
      className={`hero${nameShown ? ' is-name-shown' : ''}${revealed ? ' is-revealed' : ''}`}
      onClick={() => engineRef.current?.skip()}
      // Scrolls on its own on short screens (zoomed in, phones in landscape), where it can't fit: see hero.css.
      data-scroll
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
        <SiteFooter focusable={revealed} />
      </div>

      <canvas ref={canvasRef} className="hero__canvas" aria-hidden="true" />
    </header>
  )
}

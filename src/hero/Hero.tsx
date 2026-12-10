import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { profile, tabs, type TabId } from '../content'
import { Icon } from '../Icon'
import { AsciiEngine } from './asciiEngine'
import { DotGrid } from './DotGrid'
import './hero.css'

type Props = {
  activeTab: TabId
  onTabSelect: (id: TabId) => void
}

export function Hero({ activeTab, onTabSelect }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const nameRef = useRef<HTMLHeadingElement>(null)
  const engineRef = useRef<AsciiEngine | null>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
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

  // Arrow keys move between tabs (standard tablist behaviour).
  const onTabKey = (e: KeyboardEvent, index: number) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (index + step + tabs.length) % tabs.length
    onTabSelect(tabs[next].id)
    tabRefs.current[next]?.focus()
  }

  const focusable = revealed ? 0 : -1

  return (
    <header
      className={`hero${nameShown ? ' is-name-shown' : ''}${revealed ? ' is-revealed' : ''}`}
      onClick={() => engineRef.current?.skip()}
    >
      <DotGrid visible={revealed} />

      <nav className="hero__nav" aria-label="Elsewhere" aria-hidden={!revealed}>
        {profile.links.map((link) => (
          <a key={link.href} href={link.href} target="_blank" rel="noreferrer" tabIndex={focusable}>
            <Icon name={link.icon} />
            <span>{link.label}</span>
          </a>
        ))}
      </nav>

      <div className="hero__content">
        <h1 ref={nameRef} className="hero__name">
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
        </div>
      </div>

      <div className="hero__bottom" aria-hidden={!revealed}>
        <div className="hero__tabs" role="tablist" aria-label="Sections">
          {tabs.map((tab, index) => [
            index > 0 && <span key={`sep-${tab.id}`} className="hero__tab-sep" aria-hidden="true" />,
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls={`panel-${tab.id}`}
              tabIndex={revealed && activeTab === tab.id ? 0 : -1}
              className="hero__tab"
              onClick={() => onTabSelect(tab.id)}
              onKeyDown={(e) => onTabKey(e, index)}
            >
              <span className="hero__tab-label">{tab.label}</span>
              <span className="hero__tab-v" aria-hidden="true" style={{ animationDelay: `${index * 0.2}s` }}>
                V
              </span>
            </button>,
          ])}
        </div>
      </div>

      <canvas ref={canvasRef} className="hero__canvas" aria-hidden="true" />
    </header>
  )
}

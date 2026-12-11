import { createContext, useContext, type MouseEvent } from 'react'
import { pages } from '../content'
import './nav.css'

type Nav = {
  page: number // the page on screen
  typed: string | null // characters typed into the command bar so far (null = not typing)
  hint: string // dim suggestion while a tab is hovered or focused
  setHint: (hint: string) => void
  go: (page: number) => void // type `cd <page>`, then move there
  openDemo: (slug: string) => void // show a project's live demo (src/demo)
}

export const NavContext = createContext<Nav>({ page: 0, typed: null, hint: '', setHint: () => {}, go: () => {}, openDemo: () => {} })
export const useNav = () => useContext(NavContext)

/** `~ $ cd <section>` — shows the hovered tab as a hint, or the command being typed. Decorative: the tabs are the real links. */
export function CommandBar({ className = '' }: { className?: string }) {
  const { typed, hint } = useNav()
  return (
    <div className={`cmd${typed !== null ? ' is-typing' : ''} ${className}`} aria-hidden="true">
      <span className="cmd__prompt">~ $</span>
      <span className="cmd__line">
        cd{' '}
        {typed !== null ? <span className="cmd__arg">{typed}</span> : <span className="cmd__hint">{hint}</span>}
        <span className="cmd__caret" />
      </span>
    </div>
  )
}

/** Tabs for a run of pages, separated by vertical lines. `up` tabs point up (Λ), `down` tabs point down (V). */
export function Tabs({ from, to, dir, focusable = true }: { from: number; to: number; dir: 'up' | 'down'; focusable?: boolean }) {
  const { go, setHint } = useNav()
  const items = pages.slice(from, to).map((p, k) => ({ ...p, index: from + k }))
  if (!items.length) return null

  const onClick = (e: MouseEvent, index: number) => {
    e.preventDefault()
    go(index)
  }

  return (
    <nav className={`tabs tabs--${dir}`} aria-label={dir === 'up' ? 'Previous sections' : 'Next sections'}>
      {items.map((p, k) => [
        k > 0 && <span key={`sep-${p.id}`} className="tabs__sep" aria-hidden="true" />,
        <a
          key={p.id}
          href={`#${p.id}`}
          tabIndex={focusable ? 0 : -1}
          className="tab"
          onClick={(e) => onClick(e, p.index)}
          onMouseEnter={() => setHint(p.cmd)}
          onMouseLeave={() => setHint('')}
          onFocus={() => setHint(p.cmd)}
          onBlur={() => setHint('')}
        >
          {dir === 'up' && (
            <span className="tab__arrow" aria-hidden="true" style={{ animationDelay: `${k * 0.2}s` }}>
              Λ
            </span>
          )}
          <span className="tab__label">{p.label}</span>
          {dir === 'down' && (
            <span className="tab__arrow" aria-hidden="true" style={{ animationDelay: `${k * 0.2}s` }}>
              V
            </span>
          )}
        </a>,
      ])}
    </nav>
  )
}

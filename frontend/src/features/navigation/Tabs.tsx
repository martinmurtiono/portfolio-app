import { Fragment, type MouseEvent } from 'react'
import { pages } from '../../content'
import { useNavActions } from './NavContext'
import './navigation.css'

type Props = {
  /** The run of pages to link to: pages[from] up to (not including) pages[to]. */
  from: number
  to: number
  /** `up` tabs point up (Λ) to earlier pages, `down` tabs point down (V) to later ones. */
  dir: 'up' | 'down'
  focusable?: boolean
}

/** Tabs for a run of pages, separated by vertical lines. */
export function Tabs({ from, to, dir, focusable = true }: Props) {
  const { go, setHint } = useNavActions()
  const items = pages.slice(from, to).map((p, k) => ({ ...p, index: from + k }))
  if (!items.length) return null

  const onClick = (e: MouseEvent, index: number) => {
    e.preventDefault()
    go(index)
  }
  const arrow = (k: number) => (
    <span className="tab__arrow" aria-hidden="true" style={{ animationDelay: `${k * 0.2}s` }}>
      {dir === 'up' ? 'Λ' : 'V'}
    </span>
  )

  return (
    <nav className={`tabs tabs--${dir}`} aria-label={dir === 'up' ? 'Previous sections' : 'Next sections'}>
      {items.map((p, k) => (
        <Fragment key={p.id}>
          {k > 0 && <span className="tabs__sep" aria-hidden="true" />}
          <a
            href={`#${p.id}`}
            tabIndex={focusable ? 0 : -1}
            className="tab"
            onClick={(e) => onClick(e, p.index)}
            onMouseEnter={() => setHint(p.cmd)}
            onMouseLeave={() => setHint('')}
            onFocus={() => setHint(p.cmd)}
            onBlur={() => setHint('')}
          >
            {dir === 'up' && arrow(k)}
            <span className="tab__label">{p.label}</span>
            {dir === 'down' && arrow(k)}
          </a>
        </Fragment>
      ))}
    </nav>
  )
}

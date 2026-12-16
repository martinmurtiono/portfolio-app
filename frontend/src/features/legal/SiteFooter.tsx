import { setMotionPaused, useMotion } from '../../lib/motion'
import { LEGAL_PAGES, type LegalPageId } from './legalRoute'
import './legal.css'

type Props = {
  className?: string
  /** The document being shown, if any: its link is marked as the current page. */
  current?: LegalPageId
  /** False while the element is hidden (the home page during its intro): keeps its links out of the tab order. */
  focusable?: boolean
}

/** The site's small print: the privacy notice, the accessibility statement and the Pause animations switch. */
export function SiteFooter({ className = '', current, focusable = true }: Props) {
  const { bySystem, paused } = useMotion()
  const tabIndex = focusable ? undefined : -1

  return (
    <footer className={`site-footer ${className}`}>
      <ul>
        {Object.entries(LEGAL_PAGES).map(([id, page]) => (
          <li key={id}>
            <a href={page.path} aria-current={id === current ? 'page' : undefined} tabIndex={tabIndex}>
              {id === 'privacy' ? 'Privacy' : 'Accessibility'}
            </a>
          </li>
        ))}
        {/* With the system setting on, nothing moves anyway: no button needed. */}
        {!bySystem && (
          <li>
            <button type="button" className="site-footer__motion" tabIndex={tabIndex} onClick={() => setMotionPaused(!paused)}>
              <span aria-hidden="true">{paused ? '▶ ' : '❚❚ '}</span>
              {paused ? 'Play animations' : 'Pause animations'}
            </button>
          </li>
        )}
      </ul>
    </footer>
  )
}

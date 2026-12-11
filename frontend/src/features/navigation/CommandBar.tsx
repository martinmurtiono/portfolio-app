import { useNavState } from './NavContext'
import './navigation.css'

/** `~ $ cd <section>`: shows the hovered tab as a hint, or the command being typed. Decorative: the tabs are the real links. */
export function CommandBar({ className = '' }: { className?: string }) {
  const { typed, hint } = useNavState()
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

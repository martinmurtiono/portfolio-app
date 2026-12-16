import { pages } from '../../content'
import { useNavActions } from '../navigation/NavContext'
import './chat.css'

export const ASK_PAGE = pages.findIndex((p) => p.id === 'ask')

/** A shortcut to the chat page, floating over every other page (hidden on phones and short screens: see chat.css). */
export function AskButton() {
  const { go } = useNavActions()
  return (
    <button type="button" className="ask-fab" onClick={() => go(ASK_PAGE)}>
      <span className="ask-fab__prompt" aria-hidden="true">
        &gt;_
      </span>
      <span className="ask-fab__label">Ask about me</span>
    </button>
  )
}

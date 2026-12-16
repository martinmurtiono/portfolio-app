import { lazy, Suspense, useEffect, useMemo } from 'react'
import { pages, projectSlug, tabs } from './content'
import { ASK_PAGE, AskButton } from './features/chat/AskButton'
import { openedAtAsk } from './features/chat/askRoute'
import { useDemoRoute } from './features/demo/useDemoRoute'
import { Hero } from './features/hero/Hero'
import { NavActionsContext, NavStateContext } from './features/navigation/NavContext'
import { usePageGestures } from './features/navigation/usePageGestures'
import { usePageNavigation } from './features/navigation/usePageNavigation'
import { SectionPage } from './features/sections/SectionPage'
import './App.css'

// Loaded only when someone opens a demo: the emulator client is much bigger than the rest of the site.
const DemoScreen = lazy(() => import('./features/demo/DemoScreen'))

/** The site: full-screen pages that slide one at a time, plus the live demo dialog over them. */
export default function App() {
  const nav = usePageNavigation()
  const { demo, openDemo, closeDemo } = useDemoRoute()
  // While a demo is open, keys and swipes belong to the phone.
  usePageGestures({ enabled: demo === null, revealed: nav.revealed, isIdle: nav.isIdle, go: nav.go, step: nav.step })

  const { page, typed, hint, revealed, go, setHint, reveal, pageRefFor } = nav
  const navState = useMemo(() => ({ page, typed, hint }), [page, typed, hint])
  const navActions = useMemo(() => ({ go, setHint, openDemo }), [go, setHint, openDemo])

  // Opened at /ask: go to the chat page once the intro is done. (TODO(linkedin-sign-in): also where LinkedIn sign-in returns.)
  useEffect(() => {
    if (!revealed || !openedAtAsk) return
    history.replaceState(null, '', '/')
    go(ASK_PAGE)
  }, [revealed, go])

  return (
    <NavActionsContext value={navActions}>
      <NavStateContext value={navState}>
        <main className="pages" inert={demo !== null}>
          <div className="pages__track" style={{ transform: `translateY(${-page * 100}svh)` }}>
            {pages.map((p, index) => (
              <div
                key={p.id}
                ref={pageRefFor(index)}
                className="pages__page"
                // Off-screen pages can't be focused or read, so focus never lands somewhere invisible.
                inert={index !== page}
              >
                {index === 0 ? <Hero onRevealed={reveal} /> : <SectionPage tab={tabs[index - 1]} index={index} />}
              </div>
            ))}
          </div>
        </main>
        {/* Announce page changes to screen readers. */}
        <p className="visually-hidden" aria-live="polite">
          {revealed && page > 0 ? `${pages[page].label} section` : ''}
        </p>
        {revealed && demo === null && page !== ASK_PAGE && <AskButton />}
        {demo && (
          <Suspense fallback={null}>
            <DemoScreen key={projectSlug(demo)} project={demo} onClose={closeDemo} />
          </Suspense>
        )}
      </NavStateContext>
    </NavActionsContext>
  )
}

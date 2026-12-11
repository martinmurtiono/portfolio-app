import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { pages, projects, projectSlug } from './content'
import { Hero } from './hero/Hero'
import { NavContext } from './nav/nav'
import { SectionPage } from './sections/Sections'
import './app.css'

const TYPE_MS = 65 // per character typed into the command bar
const ENTER_MS = 280 // pause after the command is typed, before the screen moves
const MOVE_MS = 800 // the slide between pages (matches .pages__track in app.css)
const WHEEL_THRESHOLD = 40 // px of wheel travel that counts as "scroll to the next page"
const WHEEL_QUIET_MS = 180 // after a move, wheel events are ignored until they pause this long (trackpad inertia)
const SWIPE_PX = 50 // touch travel that counts as a swipe

// Loaded only when someone opens a demo: the emulator client is much bigger than the rest of the site.
const DemoScreen = lazy(() => import('./demo/DemoScreen'))

/** The interactive project for a /try/<slug> path, if there is one. */
function demoFromPath() {
  const slug = /^\/try\/([^/]+)\/?$/.exec(location.pathname)?.[1]
  return projects.find((p) => p.interactive && projectSlug(p) === slug) ?? null
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** If the event started inside a scrollable area ([data-scroll]) that can still scroll in this direction, let it scroll. */
function canScrollInside(target: EventTarget | null, dy: number) {
  const el = target instanceof Element ? target.closest<HTMLElement>('[data-scroll]') : null
  if (!el) return false
  return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0
}

function App() {
  const [page, setPage] = useState(0)
  const [typed, setTyped] = useState<string | null>(null)
  const [hint, setHint] = useState('')
  const [revealed, setRevealed] = useState(false)
  const pageRef = useRef(0)
  const busyRef = useRef(false) // typing or moving: further navigation waits
  const revealedRef = useRef(false)
  const timersRef = useRef<number[]>([])
  const pageEls = useRef<(HTMLDivElement | null)[]>([])
  const [demo, setDemo] = useState(demoFromPath)
  const demoRef = useRef(demo !== null) // while a demo is open, page navigation is off (keys belong to the phone)
  const demoOpener = useRef<HTMLElement | null>(null)

  // The demo is its own URL (/try/<slug>), so Back closes it and the link can be shared.
  const openDemo = useCallback((slug: string) => {
    demoOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    history.pushState({ demo: slug }, '', `/try/${slug}`)
    setDemo(demoFromPath())
  }, [])
  const closeDemo = useCallback(() => {
    if (history.state?.demo) history.back() // popstate below clears it
    else {
      history.replaceState(null, '', '/')
      setDemo(null)
    }
  }, [])
  useEffect(() => {
    const onPop = () => setDemo(demoFromPath())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  useEffect(() => {
    demoRef.current = demo !== null
    // Give focus back to the "Try it out" button that opened the demo.
    if (!demo) demoOpener.current?.focus({ preventScroll: true })
  }, [demo])

  /** Type `cd <page>` into the command bar; once it's typed, slide to that page. */
  const go = (target: number) => {
    if (busyRef.current || !revealedRef.current) return
    if (target < 0 || target >= pages.length || target === pageRef.current) return
    busyRef.current = true
    setHint('')
    const after = (ms: number, fn: () => void) => timersRef.current.push(window.setTimeout(fn, ms))
    const arrive = () => {
      busyRef.current = false
      setTyped(null)
      // Keep keyboard focus on screen: move it to the new page's heading.
      pageEls.current[target]?.querySelector<HTMLElement>('[data-page-focus]')?.focus({ preventScroll: true })
    }
    const move = () => {
      pageRef.current = target
      setPage(target)
    }

    if (reducedMotion()) {
      move()
      after(0, arrive)
      return
    }
    const word = pages[target].cmd
    setTyped('')
    for (let n = 1; n <= word.length; n++) after(n * TYPE_MS, () => setTyped(word.slice(0, n)))
    const moveAt = word.length * TYPE_MS + ENTER_MS
    after(moveAt, move)
    after(moveAt + MOVE_MS, arrive)
  }
  const goRef = useRef(go)
  goRef.current = go

  useEffect(() => () => timersRef.current.forEach(clearTimeout), [])

  // Scrolling, swiping and paging keys move one page at a time (after the command is typed).
  useEffect(() => {
    let wheelAcc = 0
    let lastWheel = 0
    let quietNeeded = false // set after a move so trackpad inertia doesn't skip another page
    let touch: { y: number; target: EventTarget | null } | null = null

    const step = (dir: number) => {
      const target = pageRef.current + dir
      if (target < 0 || target >= pages.length) return
      goRef.current(target)
      quietNeeded = true
    }

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || demoRef.current) return // pinch-zoom, or the demo is open
      if (canScrollInside(e.target, e.deltaY)) return
      e.preventDefault()
      const now = performance.now()
      const gap = now - lastWheel
      lastWheel = now
      if (gap > WHEEL_QUIET_MS) {
        wheelAcc = 0
        quietNeeded = false
      }
      if (busyRef.current || quietNeeded || !revealedRef.current) return
      wheelAcc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      if (Math.abs(wheelAcc) >= WHEEL_THRESHOLD) {
        step(Math.sign(wheelAcc))
        wheelAcc = 0
      }
    }

    const onKey = (e: KeyboardEvent) => {
      if (!revealedRef.current || demoRef.current || e.altKey || e.ctrlKey || e.metaKey) return
      const down = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)
      const up = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)
      if (down || up) {
        if (canScrollInside(e.target, down ? 1 : -1)) return
        e.preventDefault()
        step(down ? 1 : -1)
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        goRef.current(e.key === 'Home' ? 0 : pages.length - 1)
      }
    }

    const onTouchStart = (e: TouchEvent) => {
      touch = e.touches.length === 1 && !demoRef.current ? { y: e.touches[0].clientY, target: e.target } : null
    }
    const onTouchEnd = (e: TouchEvent) => {
      if (!touch) return
      const dy = touch.y - e.changedTouches[0].clientY
      const target = touch.target
      touch = null
      if (Math.abs(dy) < SWIPE_PX || canScrollInside(target, dy)) return
      quietNeeded = false
      step(Math.sign(dy))
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchend', onTouchEnd)
    }
  }, [])

  return (
    <NavContext.Provider value={{ page, typed, hint, setHint, go, openDemo }}>
      <main className="pages" inert={demo !== null}>
        <div className="pages__track" style={{ transform: `translateY(${-page * 100}svh)` }}>
          {pages.map((p, index) => (
            <div
              key={p.id}
              ref={(el) => {
                pageEls.current[index] = el
              }}
              className="pages__page"
              // Off-screen pages can't be focused or read, so focus never lands somewhere invisible.
              inert={index !== page}
            >
              {index === 0 ? (
                <Hero
                  onRevealed={() => {
                    revealedRef.current = true
                    setRevealed(true)
                  }}
                />
              ) : (
                <SectionPage index={index} />
              )}
            </div>
          ))}
        </div>
      </main>
      {/* Announce page changes to screen readers. */}
      <p className="visually-hidden" aria-live="polite">
        {revealed && page > 0 ? `${pages[page].label} section` : ''}
      </p>
      {demo && (
        <Suspense fallback={null}>
          <DemoScreen key={projectSlug(demo)} project={demo} onClose={closeDemo} />
        </Suspense>
      )}
    </NavContext.Provider>
  )
}

export default App

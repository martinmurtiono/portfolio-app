import { useCallback, useEffect, useRef, useState } from 'react'
import { pages } from '../../content'
import { prefersReducedMotion } from '../../lib/motion'

const TYPE_MS = 65 // per character typed into the command bar
const ENTER_MS = 280 // pause after the command is typed, before the screen moves
const MOVE_MS = 800 // the slide between pages (matches .pages__track in App.css)

/**
 * The site's page-to-page navigation: going to a page first types `cd <page>` into the command bar, then slides
 * there, then moves keyboard focus to the new page's heading. Navigation waits until the intro has finished
 * (`reveal()`), and ignores new requests while one is under way.
 */
export function usePageNavigation() {
  const [page, setPage] = useState(0)
  const [typed, setTyped] = useState<string | null>(null)
  const [hint, setHint] = useState('')
  const [revealed, setRevealed] = useState(false)

  // Read by event handlers between renders, so they live in refs too.
  const pageRef = useRef(0)
  const busyRef = useRef(false) // typing or moving: further navigation waits
  const revealedRef = useRef(false)
  const timersRef = useRef<number[]>([])
  const pageEls = useRef<(HTMLElement | null)[]>([])

  useEffect(() => () => timersRef.current.forEach(clearTimeout), [])

  const go = useCallback((target: number) => {
    if (busyRef.current || !revealedRef.current) return
    if (target < 0 || target >= pages.length || target === pageRef.current) return
    busyRef.current = true
    setHint('')
    const after = (ms: number, fn: () => void) => timersRef.current.push(window.setTimeout(fn, ms))
    const move = () => {
      pageRef.current = target
      setPage(target)
    }
    const arrive = () => {
      busyRef.current = false
      setTyped(null)
      // Keep keyboard focus on screen: move it to the new page's heading.
      pageEls.current[target]?.querySelector<HTMLElement>('[data-page-focus]')?.focus({ preventScroll: true })
    }

    if (prefersReducedMotion()) {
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
  }, [])

  /** One page up (-1) or down (+1), if there is one. Returns whether there was. */
  const step = useCallback(
    (dir: number) => {
      const target = pageRef.current + dir
      if (target < 0 || target >= pages.length) return false
      go(target)
      return true
    },
    [go],
  )

  /** The intro has finished: navigation may start. */
  const reveal = useCallback(() => {
    revealedRef.current = true
    setRevealed(true)
  }, [])

  /** Ref callback for page `index`'s element (where focus goes on arrival). One per page, kept across renders. */
  const refCallbacks = useRef(new Map<number, (el: HTMLElement | null) => void>())
  const pageRefFor = useCallback((index: number) => {
    let callback = refCallbacks.current.get(index)
    if (!callback) {
      callback = (el) => {
        pageEls.current[index] = el
      }
      refCallbacks.current.set(index, callback)
    }
    return callback
  }, [])

  /** Whether page navigation can start now (intro done, nothing under way). */
  const isIdle = useCallback(() => revealedRef.current && !busyRef.current, [])

  return { page, typed, hint, revealed, go, step, setHint, reveal, pageRefFor, isIdle }
}

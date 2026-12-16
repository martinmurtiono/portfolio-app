import { useEffect, useEffectEvent } from 'react'
import { pages } from '../../content'

const WHEEL_THRESHOLD = 40 // px of wheel travel that counts as "scroll to the next page"
const WHEEL_QUIET_MS = 180 // after a move, wheel events are ignored until they pause this long (trackpad inertia)
const SWIPE_PX = 50 // touch travel that counts as a swipe

type Options = {
  /** False while something else owns the input (the demo: keys and swipes belong to the phone). */
  enabled: boolean
  /** Whether the intro has finished, so navigation can start. */
  revealed: boolean
  isIdle: () => boolean
  go: (page: number) => void
  step: (dir: number) => boolean
}

/** If the event started inside a scrollable area ([data-scroll]) that can still scroll this way, let it scroll. */
function canScrollInside(target: EventTarget | null, dy: number) {
  const el = target instanceof Element ? target.closest<HTMLElement>('[data-scroll]') : null
  if (!el) return false
  return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0
}

/** Keys typed into a text field are text, not navigation. */
function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))
}

/** Scrolling, swiping and paging keys (arrows, Page Up/Down, Space, Home/End) move one page at a time. */
export function usePageGestures({ enabled, revealed, isIdle, go, step }: Options) {
  /** Moves a page; trackpad inertia right after a move (from any input) must not skip another page. */
  const move = (dir: number, gesture: Gesture) => {
    if (step(dir)) gesture.quietNeeded = true
  }

  // Handlers read the latest options without re-attaching the window listeners on every render.
  const onWheel = useEffectEvent((e: WheelEvent, gesture: Gesture) => {
    if (e.ctrlKey || !enabled) return // pinch-zoom, or input belongs elsewhere
    if (canScrollInside(e.target, e.deltaY)) return
    e.preventDefault()
    const now = performance.now()
    const gap = now - gesture.lastWheel
    gesture.lastWheel = now
    if (gap > WHEEL_QUIET_MS) {
      gesture.wheelAcc = 0
      gesture.quietNeeded = false
    }
    if (!isIdle() || gesture.quietNeeded) return
    gesture.wheelAcc += e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY
    if (Math.abs(gesture.wheelAcc) >= WHEEL_THRESHOLD) {
      move(Math.sign(gesture.wheelAcc), gesture)
      gesture.wheelAcc = 0
    }
  })

  const onKey = useEffectEvent((e: KeyboardEvent, gesture: Gesture) => {
    if (!revealed || !enabled || e.altKey || e.ctrlKey || e.metaKey) return
    if (isTyping(e.target)) return // Space, Home and End belong to the text field (the chat's question box)
    const down = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)
    const up = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)
    if (down || up) {
      if (canScrollInside(e.target, down ? 1 : -1)) return
      e.preventDefault()
      move(down ? 1 : -1, gesture)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      go(e.key === 'Home' ? 0 : pages.length - 1)
    }
  })

  const onTouchStart = useEffectEvent((e: TouchEvent, gesture: Gesture) => {
    gesture.touch = e.touches.length === 1 && enabled ? { y: e.touches[0].clientY, target: e.target } : null
  })

  const onTouchEnd = useEffectEvent((e: TouchEvent, gesture: Gesture) => {
    const touch = gesture.touch
    if (!touch) return
    gesture.touch = null
    const dy = touch.y - e.changedTouches[0].clientY
    if (Math.abs(dy) < SWIPE_PX || canScrollInside(touch.target, dy)) return
    gesture.quietNeeded = false
    move(Math.sign(dy), gesture)
  })

  useEffect(() => {
    const gesture: Gesture = { wheelAcc: 0, lastWheel: 0, quietNeeded: false, touch: null }
    const wheel = (e: WheelEvent) => onWheel(e, gesture)
    const key = (e: KeyboardEvent) => onKey(e, gesture)
    const touchStart = (e: TouchEvent) => onTouchStart(e, gesture)
    const touchEnd = (e: TouchEvent) => onTouchEnd(e, gesture)
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', key)
    window.addEventListener('touchstart', touchStart, { passive: true })
    window.addEventListener('touchend', touchEnd, { passive: true })
    return () => {
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', key)
      window.removeEventListener('touchstart', touchStart)
      window.removeEventListener('touchend', touchEnd)
    }
  }, [])
}

/** In-progress gesture tracking, kept across events. */
type Gesture = {
  wheelAcc: number
  lastWheel: number
  quietNeeded: boolean
  touch: { y: number; target: EventTarget | null } | null
}

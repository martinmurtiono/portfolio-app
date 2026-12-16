import { useEffect, useEffectEvent } from 'react'
import { pages } from '../../content'

const WHEEL_THRESHOLD = 40 // px of wheel travel that counts as "scroll to the next page"
const WHEEL_QUIET_MS = 180 // after a move, wheel events are ignored until they pause this long (trackpad inertia)
const EDGE_QUIET_MS = 300 // after scrolling a section to its end, a longer pause, so a slow wheel spin doesn't move on
// A trackpad keeps sending momentum events for a second or more after the fingers lift, so a second swipe often
// starts before they stop, with no pause between them. Momentum only ever slows down; a new swipe speeds up. So once
// the wheel's speed has fallen to half its peak (momentum), speeding up again to RISE_FACTOR times its lowest since
// (and at least RISE_MIN_PX an event) starts a new gesture too. A swipe still speeding up is the same swipe. Speed is
// averaged over SPEED_EVENTS events: browsers merge events that arrive in the same frame, adding up their travel.
const RISE_FACTOR = 2
const RISE_MIN_PX = 8
const SPEED_EVENTS = 3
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

/** The scrollable area ([data-scroll]) an event happened in, if any. */
const scrollAreaOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('[data-scroll]') : null)

/** Which ways a scrollable area can still scroll. */
function room(el: HTMLElement | null) {
  return el ? { up: el.scrollTop > 0, down: el.scrollTop + el.clientHeight < el.scrollHeight - 1 } : { up: false, down: false }
}

/** If the event started inside a scrollable area that can still scroll this way, let it scroll. */
function canScrollInside(target: EventTarget | null, dy: number) {
  const r = room(scrollAreaOf(target))
  return dy > 0 ? r.down : r.up
}

/**
 * Follows the wheel's speed (travel per event, averaged over the last few) through a gesture. Returns true when a
 * trackpad swipe starts during the last one's momentum: the speed fell to half its peak, then doubled again.
 */
function trackSpeed(gesture: Gesture, speed: number, afterPause: boolean) {
  gesture.speeds = afterPause ? [speed] : [...gesture.speeds, speed].slice(-SPEED_EVENTS)
  const avg = gesture.speeds.reduce((a, b) => a + b, 0) / gesture.speeds.length
  const slowedDown = gesture.lowSpeed <= gesture.peakSpeed / 2
  const speedingUp = !afterPause && slowedDown && avg >= RISE_MIN_PX && avg >= gesture.lowSpeed * RISE_FACTOR
  if (afterPause || speedingUp) {
    if (speedingUp) gesture.speeds = [speed]
    gesture.peakSpeed = gesture.lowSpeed = speed
  } else if (avg > gesture.peakSpeed) {
    gesture.peakSpeed = gesture.lowSpeed = avg
  } else {
    gesture.lowSpeed = Math.min(gesture.lowSpeed, avg)
  }
  return speedingUp
}

/** Keys typed into a text field are text, not navigation. */
function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))
}

/**
 * Scrolling, swiping and paging keys (arrows, Page Up/Down, Space, Home/End) move one page at a time.
 *
 * In a section taller than the screen they scroll it first. The gesture that scrolls it to its end stops there:
 * a trackpad's momentum, the rest of a swipe or a held key doesn't run on into the next section. A new gesture,
 * started at the end, moves on (SectionPage shows a hint there).
 */
export function usePageGestures({ enabled, revealed, isIdle, go, step }: Options) {
  /** Moves a page; trackpad inertia right after a move (from any input) must not skip another page. */
  const move = (dir: number, gesture: Gesture) => {
    if (step(dir)) gesture.quietNeeded = true
  }

  // Handlers read the latest options without re-attaching the window listeners on every render.
  const onWheel = useEffectEvent((e: WheelEvent, gesture: Gesture) => {
    if (e.ctrlKey || !enabled) return // pinch-zoom, or input belongs elsewhere
    const now = performance.now()
    const delta = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY
    // A pause ends a gesture: a longer one after it scrolled a section, so a slow wheel spin doesn't run on.
    const paused = now - gesture.lastWheel > (gesture.scrolledInside ? EDGE_QUIET_MS : WHEEL_QUIET_MS)
    const speedingUp = trackSpeed(gesture, Math.abs(delta), paused)
    if (canScrollInside(e.target, e.deltaY)) {
      // This gesture scrolls the section. When the section runs out, the rest of it (momentum included) is spent:
      // only a new gesture, after a pause, may move to another page.
      gesture.lastWheel = now
      gesture.wheelAcc = 0
      gesture.quietNeeded = true
      gesture.scrolledInside = true
      return
    }
    e.preventDefault()
    gesture.lastWheel = now
    // A new gesture: after a pause, or a trackpad swipe that starts while the last one's momentum still runs.
    if (paused || speedingUp) {
      gesture.wheelAcc = 0
      gesture.quietNeeded = false
      gesture.scrolledInside = false
    }
    if (!isIdle() || gesture.quietNeeded) return
    gesture.wheelAcc += delta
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
      // A held key scrolls to the end of the section and stops there; pressing it again moves on.
      if (e.repeat) return
      move(down ? 1 : -1, gesture)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      go(e.key === 'Home' ? 0 : pages.length - 1)
    }
  })

  const onTouchStart = useEffectEvent((e: TouchEvent, gesture: Gesture) => {
    // Which ways the section could scroll when the finger went down: a swipe that scrolls it (even to its end) is a
    // scroll; only one that starts at the end moves to another page.
    gesture.touch =
      e.touches.length === 1 && enabled ? { y: e.touches[0].clientY, room: room(scrollAreaOf(e.target)) } : null
  })

  const onTouchEnd = useEffectEvent((e: TouchEvent, gesture: Gesture) => {
    const touch = gesture.touch
    if (!touch) return
    gesture.touch = null
    const dy = touch.y - e.changedTouches[0].clientY
    if (Math.abs(dy) < SWIPE_PX || (dy > 0 ? touch.room.down : touch.room.up)) return
    gesture.quietNeeded = false
    move(Math.sign(dy), gesture)
  })

  useEffect(() => {
    const gesture: Gesture = { wheelAcc: 0, lastWheel: 0, speeds: [], peakSpeed: 0, lowSpeed: 0, quietNeeded: false, scrolledInside: false, touch: null }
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
  /** Wheel travel of the last few events, to tell a new trackpad swipe (speeding up) from momentum (slowing down). */
  speeds: number[]
  /** The current wheel gesture's top average speed, and its lowest since then. */
  peakSpeed: number
  lowSpeed: number
  quietNeeded: boolean
  /** The last wheel gesture scrolled a section rather than the page. */
  scrolledInside: boolean
  /** Where the finger went down, and which ways its section could still scroll then. */
  touch: { y: number; room: { up: boolean; down: boolean } } | null
}

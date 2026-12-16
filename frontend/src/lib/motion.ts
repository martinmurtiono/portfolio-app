import { useSyncExternalStore } from 'react'

// Less motion comes from either of two places:
//   - the visitor's system setting (prefers-reduced-motion), or
//   - the site's own "Pause animations" button (WCAG 2.2.2: anything that moves, blinks or animates for more than
//     five seconds must be pausable), remembered in localStorage and marked on <html> as data-motion="paused" so
//     the CSS can stop every animation and transition (styles/global.css).

const KEY = 'motion'
const EVENT = 'motionchange'
const system = window.matchMedia('(prefers-reduced-motion: reduce)')

function readPaused(): boolean {
  try {
    return localStorage.getItem(KEY) === 'paused'
  } catch {
    return false // storage blocked: the button still works for this page view
  }
}

let paused = readPaused()
const mark = () => document.documentElement.toggleAttribute('data-motion-paused', paused)
mark()

/** True when the visitor asked for less motion (system setting or Pause animations): animations jump to their end. */
export function prefersReducedMotion(): boolean {
  return system.matches || paused
}

/** True when the system setting already asks for less motion, so the site's own button has nothing to do. */
export function systemReducesMotion(): boolean {
  return system.matches
}

/** The "Pause animations" setting. */
export function setMotionPaused(next: boolean) {
  paused = next
  try {
    if (next) localStorage.setItem(KEY, 'paused')
    else localStorage.removeItem(KEY)
  } catch {
    // storage blocked: not remembered, but applied
  }
  mark()
  window.dispatchEvent(new Event(EVENT))
}

/** Calls `listener` whenever either source of reduced motion changes. Returns the unsubscribe function. */
export function onMotionChange(listener: () => void): () => void {
  window.addEventListener(EVENT, listener)
  system.addEventListener('change', listener)
  return () => {
    window.removeEventListener(EVENT, listener)
    system.removeEventListener('change', listener)
  }
}

/** React view of the motion settings. */
export function useMotion() {
  const reduced = useSyncExternalStore(onMotionChange, prefersReducedMotion)
  const bySystem = useSyncExternalStore(onMotionChange, systemReducesMotion)
  return { reduced, bySystem, paused: reduced && !bySystem }
}

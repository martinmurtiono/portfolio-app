import { useCallback, useEffect, useRef, useState } from 'react'
import { projects, projectSlug, type Project } from '../../content'

/** The interactive project for a /try/<slug> path, if there is one. */
function demoFromPath(): Project | null {
  const slug = /^\/try\/([^/]+)\/?$/.exec(location.pathname)?.[1]
  return projects.find((p) => p.interactive && projectSlug(p) === slug) ?? null
}

/**
 * The open demo, kept in the URL (/try/<slug>) so the link can be shared and the browser's Back button closes it.
 * When it closes, focus goes back to whatever opened it (the "Try it out" button).
 */
export function useDemoRoute() {
  const [demo, setDemo] = useState(demoFromPath)
  const opener = useRef<HTMLElement | null>(null)

  const openDemo = useCallback((slug: string) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    history.pushState({ demo: slug }, '', `/try/${slug}`)
    setDemo(demoFromPath())
  }, [])

  const closeDemo = useCallback(() => {
    if (history.state?.demo) history.back() // popstate below clears it
    else {
      // Opened from a direct link: there is no page of ours to go back to.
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
    if (!demo) opener.current?.focus({ preventScroll: true })
  }, [demo])

  return { demo, openDemo, closeDemo }
}

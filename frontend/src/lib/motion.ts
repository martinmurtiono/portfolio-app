/** True when the visitor asked their OS for less motion: animations then jump straight to their end. */
export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * /ask opens the site on the chat page. LinkedIn's sign-in sends visitors back to /ask?signin=<result>
 * (backend/src/auth/routes.ts), so they land where they were.
 */
const params = new URLSearchParams(location.search)

/** The site was opened at /ask. */
export const openedAtAsk = /^\/ask\/?$/.test(location.pathname)

/** How a LinkedIn sign-in just went, if the visitor is coming back from one. */
export const signInResult = openedAtAsk ? (params.get('signin') as 'ok' | 'cancelled' | 'error' | 'unavailable' | null) : null

/**
 * /ask opens the site on the chat page.
 * TODO(linkedin-sign-in): LinkedIn's sign-in sends visitors back to /ask?signin=<result>
 * (backend/src/auth/routes.ts), so they land where they were.
 */
// const params = new URLSearchParams(location.search) // TODO(linkedin-sign-in)

/** The site was opened at /ask. */
export const openedAtAsk = /^\/ask\/?$/.test(location.pathname)

// TODO(linkedin-sign-in):
// /** How a LinkedIn sign-in just went, if the visitor is coming back from one. */
// export const signInResult = openedAtAsk ? (params.get('signin') as 'ok' | 'cancelled' | 'error' | 'unavailable' | null) : null

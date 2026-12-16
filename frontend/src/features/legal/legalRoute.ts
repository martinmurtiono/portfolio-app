/** The site's own documents, each at its own path (nginx and Vite serve index.html for both). */
export const LEGAL_PAGES = {
  privacy: { path: '/privacy', title: 'Privacy notice' },
  accessibility: { path: '/accessibility', title: 'Accessibility statement' },
} as const

export type LegalPageId = keyof typeof LEGAL_PAGES

/** The document for the current path, if the site was opened at one. */
export function legalPageFromPath(pathname = location.pathname): LegalPageId | null {
  const path = pathname.replace(/\/+$/, '') || '/'
  for (const [id, page] of Object.entries(LEGAL_PAGES)) if (page.path === path) return id as LegalPageId
  return null
}

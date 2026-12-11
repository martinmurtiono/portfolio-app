import { createContext, use } from 'react'

/** What's on screen. Changes often (every typed character), so only components that show it read it. */
export type NavState = {
  /** Index into `pages` of the page on screen. */
  page: number
  /** Characters typed into the command bar so far (null = not typing). */
  typed: string | null
  /** Dim suggestion while a tab is hovered or focused. */
  hint: string
}

/** What components can do. Stable for the app's lifetime, so reading it never causes a re-render. */
export type NavActions = {
  /** Type `cd <page>` into the command bar, then move there. */
  go: (page: number) => void
  setHint: (hint: string) => void
  /** Show a project's live demo (features/demo). */
  openDemo: (slug: string) => void
}

export const NavStateContext = createContext<NavState | null>(null)
export const NavActionsContext = createContext<NavActions | null>(null)

export function useNavState(): NavState {
  const value = use(NavStateContext)
  if (!value) throw new Error('useNavState must be used inside <NavStateContext>')
  return value
}

export function useNavActions(): NavActions {
  const value = use(NavActionsContext)
  if (!value) throw new Error('useNavActions must be used inside <NavActionsContext>')
  return value
}

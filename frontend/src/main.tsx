import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import App from './App'
import { legalPageFromPath } from './features/legal/legalRoute'

// /privacy and /accessibility are plain documents, not part of the sliding site.
const LegalPage = lazy(() => import('./features/legal/LegalPage'))
const legalPage = legalPageFromPath()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {legalPage ? (
      <Suspense fallback={null}>
        <LegalPage id={legalPage} />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)

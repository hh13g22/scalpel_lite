import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { TempleSolver } from './TempleSolver'
import '../styles.css'
import { bootstrapTheme } from '../shared/apply-theme'
import { DiagnosticErrorBoundary, installRendererDiagnostics } from '../shared/diagnostics'
import { bootstrapLocale, bootstrapLocaleSync, LocaleProvider } from '../shared/locale'

bootstrapLocaleSync()
void bootstrapLocale()
void bootstrapTheme()
installRendererDiagnostics('temple-solver')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DiagnosticErrorBoundary source="temple-solver">
      <LocaleProvider>
        <TempleSolver />
      </LocaleProvider>
    </DiagnosticErrorBoundary>
  </StrictMode>,
)

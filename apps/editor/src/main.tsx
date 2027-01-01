// Entry of the Vite SPA (replaces app/layout.tsx).

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import './globals.css'
import { ThemeProvider } from '@/components/providers/ThemeProvider'
import AuthSessionProvider from '@/components/providers/SessionProvider'
import { SnackbarProvider } from '@/contexts/SnackbarContext'
import { watchMissingFiles } from '@/lib/stale-version'
import { router } from './routes'

watchMissingFiles()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <AuthSessionProvider>
        <SnackbarProvider>
          <RouterProvider router={router} />
        </SnackbarProvider>
      </AuthSessionProvider>
    </ThemeProvider>
  </StrictMode>,
)

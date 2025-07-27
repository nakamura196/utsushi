'use client'

import { createContext, useContext, useState, useCallback, ReactNode } from 'react'
import { Snackbar, SnackbarType } from '@/components/ui/Snackbar'

interface SnackbarMessage {
  id: string
  message: string
  type: SnackbarType
  duration?: number
}

interface SnackbarContextType {
  showSnackbar: (message: string, type?: SnackbarType, duration?: number) => void
}

const SnackbarContext = createContext<SnackbarContextType | undefined>(undefined)

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [snackbars, setSnackbars] = useState<SnackbarMessage[]>([])

  const showSnackbar = useCallback((message: string, type: SnackbarType = 'info', duration = 4000) => {
    const id = Date.now().toString()
    setSnackbars(prev => [...prev, { id, message, type, duration }])
  }, [])

  const removeSnackbar = useCallback((id: string) => {
    setSnackbars(prev => prev.filter(snackbar => snackbar.id !== id))
  }, [])

  return (
    <SnackbarContext.Provider value={{ showSnackbar }}>
      {children}
      {snackbars.map(snackbar => (
        <Snackbar
          key={snackbar.id}
          message={snackbar.message}
          type={snackbar.type}
          duration={snackbar.duration}
          onClose={() => removeSnackbar(snackbar.id)}
        />
      ))}
    </SnackbarContext.Provider>
  )
}

export function useSnackbar() {
  const context = useContext(SnackbarContext)
  if (context === undefined) {
    throw new Error('useSnackbar must be used within a SnackbarProvider')
  }
  return context
}
'use client'

import { createContext, useContext, useState, ReactNode } from 'react'

interface StorageContextType {
  provider: string
  isAuthenticated: boolean
  setProvider: (provider: string) => void
  authenticate: () => Promise<void>
  logout: () => Promise<void>
}

const StorageContext = createContext<StorageContextType | null>(null)

export function StorageProvider({ children }: { children: ReactNode }) {
  const [provider, setProvider] = useState<string>('github')
  const [isAuthenticated, setIsAuthenticated] = useState(false)

  const authenticate = async () => {
    try {
      const response = await fetch(`/api/storage/auth?provider=${provider}`, {
        method: 'POST'
      })
      
      if (!response.ok) {
        throw new Error('Authentication failed')
      }
      
      const data = await response.json()
      if (data.authUrl) {
        // Redirect to OAuth
        window.location.href = data.authUrl
      } else {
        setIsAuthenticated(true)
      }
    } catch (error) {
      console.error('Authentication error:', error)
    }
  }

  const logout = async () => {
    try {
      await fetch(`/api/storage/logout?provider=${provider}`, {
        method: 'POST'
      })
      setIsAuthenticated(false)
    } catch (error) {
      console.error('Logout error:', error)
    }
  }

  return (
    <StorageContext.Provider value={{
      provider,
      isAuthenticated,
      setProvider,
      authenticate,
      logout
    }}>
      {children}
    </StorageContext.Provider>
  )
}

export const useStorage = () => {
  const context = useContext(StorageContext)
  if (!context) {
    throw new Error('useStorage must be used within StorageProvider')
  }
  return context
}
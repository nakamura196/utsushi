'use client'

// Sign-in state, replacing next-auth/react.
//
// The API Worker (worker/src) runs the GitHub login and keeps the token in an
// HttpOnly cookie, so page JavaScript only ever sees who is signed in
// (`/api/auth/session` → `{ user }`, or `{}` when signed out). The hook and
// function names match next-auth's, so components changed only their import.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { CSRF_HEADER } from '@/lib/github-routes'
import { setGitHubAnonymous } from '@/lib/github-anonymous'

export interface SessionUser {
  login: string
  name?: string | null
  email?: string | null
  image?: string | null
}

export interface Session {
  user: SessionUser
}

export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated'

interface SessionContextValue {
  data: Session | null
  status: SessionStatus
  update: () => Promise<void>
}

const SessionContext = createContext<SessionContextValue | null>(null)

export async function fetchSession(): Promise<Session | null> {
  const res = await fetch('/api/auth/session', { cache: 'no-store', credentials: 'same-origin' })
  if (!res.ok) return null
  const body = (await res.json().catch(() => ({}))) as Partial<Session>
  return body.user ? { user: body.user } : null
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Session | null>(null)
  const [status, setStatus] = useState<SessionStatus>('loading')

  const update = useCallback(async () => {
    try {
      const session = await fetchSession()
      // Before the status changes, so pages that start reading on it already use the right route.
      setGitHubAnonymous(!session)
      setData(session)
      setStatus(session ? 'authenticated' : 'unauthenticated')
    } catch {
      setGitHubAnonymous(true)
      setData(null)
      setStatus('unauthenticated')
    }
  }, [])

  useEffect(() => {
    void update()
    const onSignOut = () => {
      setGitHubAnonymous(true)
      setData(null)
      setStatus('unauthenticated')
    }
    window.addEventListener(SIGNED_OUT_EVENT, onSignOut)
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignOut)
  }, [update])

  return <SessionContext.Provider value={{ data, status, update }}>{children}</SessionContext.Provider>
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>')
  return ctx
}

/** Go to GitHub to sign in, then come back to `callbackUrl` (default: this page). */
// The provider argument is kept for next-auth's call shape; GitHub is the only one.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function signIn(_provider: 'github' = 'github', options: { callbackUrl?: string } = {}): void {
  const callbackUrl = options.callbackUrl ?? window.location.href
  window.location.assign(`/api/auth/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`)
}

const SIGNED_OUT_EVENT = 'tei-editor:signed-out'

/** Drop the session cookie. With `redirect` (default), go to `callbackUrl` or the home page. */
export async function signOut(options: { redirect?: boolean; callbackUrl?: string } = {}): Promise<void> {
  await fetch('/api/auth/signout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { [CSRF_HEADER]: '1' },
  }).catch(() => undefined)
  window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
  if (options.redirect !== false) {
    window.location.assign(options.callbackUrl ?? '/')
  }
}

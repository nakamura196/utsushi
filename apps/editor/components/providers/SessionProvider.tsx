'use client'

import { SessionProvider } from '@/lib/session'

export default function AuthSessionProvider({
  children
}: {
  children: React.ReactNode
}) {
  return <SessionProvider>{children}</SessionProvider>
}

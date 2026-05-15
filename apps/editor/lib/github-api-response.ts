import { NextResponse } from 'next/server'

export function tokenInvalidResponse(error: unknown): NextResponse | null {
  const status = (error as { status?: number })?.status
  if (status !== 401) return null
  return NextResponse.json(
    { error: 'GitHub token invalid or expired. Please sign in again.', code: 'TOKEN_INVALID' },
    { status: 401 }
  )
}

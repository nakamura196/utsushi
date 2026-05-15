import { signIn, signOut } from 'next-auth/react'

export async function fetchGitHubAPI(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init)
  if (response.status === 401) {
    try {
      const body = await response.clone().json()
      if (body?.code === 'TOKEN_INVALID') {
        await signOut({ redirect: false })
        await signIn('github', { callbackUrl: window.location.href })
      }
    } catch {
      // response body wasn't JSON; ignore and let caller handle
    }
  }
  return response
}

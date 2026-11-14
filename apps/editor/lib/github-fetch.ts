import { signIn, signOut } from '@/lib/session'
import { handleGitHubRoute } from '@/lib/github-routes'

/**
 * fetch() for the app's GitHub calls. `/api/github/...` is answered in the
 * browser (lib/github-routes.ts), which reaches GitHub through the API Worker.
 * A dead GitHub token sends the user through sign-in again.
 */
export async function fetchGitHubAPI(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const url = new URL(
    typeof input === 'string' || input instanceof URL ? input : input.url,
    window.location.origin,
  )
  const response = url.pathname.startsWith('/api/github/')
    ? await handleGitHubRoute(url, init)
    : await fetch(input, init)
  if (response.status === 401) {
    try {
      const body = await response.clone().json()
      if (body?.code === 'TOKEN_INVALID') {
        await signOut({ redirect: false })
        signIn('github', { callbackUrl: window.location.href })
      }
    } catch {
      // response body wasn't JSON; ignore and let caller handle
    }
  }
  return response
}

import { signIn, signOut } from '@/lib/session'
import { handleGitHubRoute } from '@/lib/github-routes'

const beforeSignIn = new Set<() => boolean>()

/**
 * Called before a dead token takes the user to the sign-in page: the time to keep unsaved work.
 * With `false` (it could not be kept) the page stays, and the caller is to tell the user. Returns the way to stop it.
 */
export function onSignInAgain(keep: () => boolean): () => void {
  beforeSignIn.add(keep)
  return () => {
    beforeSignIn.delete(keep)
  }
}

/** Drop the session with the dead token and sign in, coming back to this page. */
export async function signInAgain(): Promise<void> {
  await signOut({ redirect: false })
  signIn('github', { callbackUrl: window.location.href })
}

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
        const kept = [...beforeSignIn].map((keep) => keep())
        if (!kept.includes(false)) await signInAgain()
      }
    } catch {
      // response body wasn't JSON; ignore and let caller handle
    }
  }
  return response
}

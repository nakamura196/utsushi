// Reading public repositories without signing in (docs/plans/public-trial.md, B).
//
// Signed out, the browser talks to GitHub directly instead of through the API Worker:
// - API calls go to api.github.com, unauthenticated (CORS is open for them). GitHub allows 60 per hour per
//   visitor's IP; going through the Worker would make every visitor share one IP's 60.
// - File bodies and images come from raw.githubusercontent.com, which does not count against the 60.
// Nothing here writes: every write path is behind `canWrite` (lib/repo-access.ts), false when signed out.

export const GITHUB_API = 'https://api.github.com'
export const GITHUB_RAW = 'https://raw.githubusercontent.com'

/** Fired on `window` when the hourly limit is used up; `detail.resetAt` is a Date or null. */
export const RATE_LIMIT_EVENT = 'utsushi:github-rate-limit'
/** Fired on `window` when a repository is not found while signed out (missing, or private). */
export const REPO_NOT_FOUND_EVENT = 'utsushi:github-repo-not-found'

let anonymous = false

/** Set by the session provider: true once we know nobody is signed in. */
export function setGitHubAnonymous(on: boolean) {
  anonymous = on
}

export function isGitHubAnonymous(): boolean {
  return anonymous
}

/** The time the limit resets, from a GitHub answer that ran out of it; null when it did not. */
export function rateLimitResetOf(res: Pick<Response, 'status' | 'headers'>): Date | null | undefined {
  if (res.status !== 403 && res.status !== 429) return undefined
  if (res.headers.get('x-ratelimit-remaining') !== '0') return undefined
  const reset = Number(res.headers.get('x-ratelimit-reset'))
  return Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000) : null
}

const REPO_PATH = /^\/repos\/[^/]+\/[^/]+\/?$/

/** fetch for the anonymous Octokit: no cookies, no browser cache, and the two notices above. */
export async function anonymousFetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, { ...init, cache: 'no-store', credentials: 'omit' })
  const resetAt = rateLimitResetOf(res)
  if (resetAt !== undefined) {
    window.dispatchEvent(new CustomEvent(RATE_LIMIT_EVENT, { detail: { resetAt } }))
  } else if (res.status === 404) {
    const path = new URL(String(url instanceof Request ? url.url : url)).pathname
    if (REPO_PATH.test(path)) window.dispatchEvent(new CustomEvent(REPO_NOT_FOUND_EVENT, { detail: { path } }))
  }
  return res
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')

/** raw.githubusercontent.com URL of a file; the default branch when `ref` is empty. */
export function rawUrl(owner: string, repo: string, path: string, ref?: string): string {
  const at = ref ? `refs/heads/${encodePath(ref)}` : 'HEAD'
  return `${GITHUB_RAW}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${at}/${encodePath(path)}`
}

/** Git's blob id of some bytes: sha1("blob <size>\0" + bytes). Lets a raw read carry the same `sha` as the API. */
export async function gitBlobSha(bytes: Uint8Array): Promise<string> {
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`)
  const all = new Uint8Array(head.length + bytes.length)
  all.set(head)
  all.set(bytes, head.length)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', all))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** The shape of the contents API's answer for a file, as far as the app reads it. */
export interface RawFileContent {
  type: 'file'
  name: string
  path: string
  sha: string
  size: number
  encoding: 'base64'
  content: string
}

/**
 * Read one file from raw.githubusercontent.com, in the contents API's shape.
 * `null` when raw has no such file (a directory, a missing file or a private repository).
 */
export async function readRawFile(
  owner: string,
  repo: string,
  path: string,
  ref?: string,
  fetcher: typeof fetch = fetch,
): Promise<RawFileContent | null> {
  if (!path || path.endsWith('/')) return null
  const res = await fetcher(rawUrl(owner, repo, path, ref), { cache: 'no-store', credentials: 'omit' })
  if (!res.ok) return null
  const bytes = new Uint8Array(await res.arrayBuffer())
  return {
    type: 'file',
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    sha: await gitBlobSha(bytes),
    size: bytes.length,
    encoding: 'base64',
    content: bytesToBase64(bytes),
  }
}

/** A path that names a file by its extension: when raw has no such file, the API will not either. */
export function looksLikeFile(path: string): boolean {
  return /\.(xml|json|txt|md|csv|tsv)$/i.test(path)
}

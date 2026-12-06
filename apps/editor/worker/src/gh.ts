// Thin pass-through from `/api/gh/*` to `https://api.github.com/*`.
//
// The browser runs all GitHub logic (Octokit with baseUrl `/api/gh`); this
// Worker only adds the user's token, which never leaves the Worker. The body
// is streamed both ways and never parsed, so CPU stays near zero even for
// large trees.
//
// Only the calls the app makes are allowed (method + path), so a script
// running in the page cannot use the token for anything else (delete a repo,
// change settings, read gists, ...).

const SEG = '[A-Za-z0-9_.-]+'
const REPO = `/repos/${SEG}/${SEG}`

const ALLOW: Array<[method: string, path: RegExp]> = [
  ['GET', /^\/user$/],
  ['GET', /^\/user\/repos$/],
  ['GET', new RegExp(`^${REPO}$`)],
  ['GET', new RegExp(`^${REPO}/branches$`)],
  ['GET', new RegExp(`^${REPO}/contents(/.*)?$`)],
  ['PUT', new RegExp(`^${REPO}/contents/.+$`)],
  ['GET', new RegExp(`^${REPO}/git/trees/[0-9a-f]{40}$`)],
  ['GET', new RegExp(`^${REPO}/git/blobs/[0-9a-f]{40}$`)],
  ['GET', new RegExp(`^${REPO}/git/commits/[0-9a-f]{40}$`)],
  ['GET', new RegExp(`^${REPO}/git/ref/heads/.+$`)],
  ['GET', new RegExp(`^${REPO}/commits/[^/]+$`)],
  // The latest commit of a book's file or folder (`?path=…&per_page=1`), shown as "Last commit" in the book lists.
  ['GET', new RegExp(`^${REPO}/commits$`)],
  // Who can be chosen as an assignee (lib/collaborators.ts). Listing only; adding or removing people is refused.
  ['GET', new RegExp(`^${REPO}/collaborators$`)],
  // Uploaded page images are binary, so they go up as base64 blobs (lib/github-commit.ts).
  ['POST', new RegExp(`^${REPO}/git/blobs$`)],
  ['POST', new RegExp(`^${REPO}/git/trees$`)],
  ['POST', new RegExp(`^${REPO}/git/commits$`)],
  // Squash-save moves the branch with a forced update (lib/github-squash-save.ts).
  ['PATCH', new RegExp(`^${REPO}/git/refs/heads/.+$`)],
]

export function isAllowed(method: string, rawPath: string): boolean {
  // Octokit percent-encodes `/` inside a parameter (`git/ref/heads%2Fmain`,
  // `contents/docs%2Fa.xml`), so match on the path with `%2F` decoded. The raw
  // path is what gets forwarded; GitHub accepts both forms.
  const path = rawPath.replace(/%2f/gi, '/')
  // Reject dot segments outright; `..` would otherwise be normalised by URL
  // parsing into a path outside the allowlist.
  if (/(^|\/)\.\.?(\/|$)/.test(path) || /%2e/i.test(path)) return false
  return ALLOW.some(([m, re]) => m === method && re.test(path))
}

/** Request headers forwarded to GitHub. Never the browser's cookies. */
const FORWARD_REQUEST = ['accept', 'content-type', 'if-none-match', 'x-github-api-version']
/** Response headers passed back. Never GitHub's Set-Cookie. */
const FORWARD_RESPONSE = [
  'content-type',
  'etag',
  'link',
  'x-ratelimit-limit',
  'x-ratelimit-remaining',
  'x-ratelimit-reset',
  'x-ratelimit-resource',
  'x-github-request-id',
]

export async function passThrough(
  request: Request,
  path: string,
  search: string,
  token: string,
): Promise<Response> {
  const headers = new Headers()
  for (const name of FORWARD_REQUEST) {
    const v = request.headers.get(name)
    if (v) headers.set(name, v)
  }
  headers.set('authorization', `Bearer ${token}`)
  headers.set('user-agent', 'tei-iiif-editor-api')

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
  const upstream = await fetch(`https://api.github.com${path}${search}`, {
    method: request.method,
    headers,
    // Bodies are JSON: a TEI file, or an uploaded page image as base64 (a few MB at most).
    // Buffering avoids streaming-upload quirks.
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: 'manual',
  })

  const out = new Headers()
  for (const name of FORWARD_RESPONSE) {
    const v = upstream.headers.get(name)
    if (v) out.set(name, v)
  }
  // GitHub says `private, max-age=60`. A cached directory listing or blob SHA
  // right after a save would make the next save fail with a conflict.
  out.set('cache-control', 'no-store')
  return new Response(upstream.body, { status: upstream.status, headers: out })
}

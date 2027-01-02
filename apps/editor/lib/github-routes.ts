// The old `/api/github/*` routes, run in the browser.
//
// Until Stage 1 of docs/plans/vite-spa.md, these ran as Next API routes that
// held the user's GitHub token. The token now lives only in the API Worker
// (worker/src), which passes calls through at `/api/gh/*`. The logic moved
// here unchanged, and it still answers with a `Response` in the same shape,
// so the components that call `/api/github/...` keep working as they were.
//
// Only fetchGitHubAPI (lib/github-fetch.ts) should call this.

import { Octokit } from '@octokit/rest'
import { GitHubTreeAPI } from '@/lib/github-tree-api'
import { utf8ToBase64 } from '@/lib/base64'
import { commitReplacingPreviousSave } from '@/lib/github-squash-save'
import { GITHUB_API, anonymousFetch, isGitHubAnonymous, looksLikeFile, readRawFile } from '@/lib/github-anonymous'

/** Header the API Worker requires on writes (CSRF). */
export const CSRF_HEADER = 'x-tei-editor'

/**
 * Octokit that talks to the API Worker instead of api.github.com. No token here.
 * Signed out, it talks to api.github.com directly, unauthenticated (lib/github-anonymous.ts).
 */
export function browserOctokit(origin: string = window.location.origin): Octokit {
  if (isGitHubAnonymous()) {
    return new Octokit({ baseUrl: GITHUB_API, request: { fetch: anonymousFetch } })
  }
  return new Octokit({
    baseUrl: `${origin}/api/gh`,
    request: {
      // Never serve a GitHub answer from the browser cache: a stale blob SHA
      // right after a save would make the next save fail with a conflict.
      // The CSRF header is added here, on every request: Octokit's constructor
      // has no `headers` option and silently drops one.
      fetch: (url: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers)
        headers.set(CSRF_HEADER, '1')
        return fetch(url, { ...init, headers, cache: 'no-store', credentials: 'same-origin' })
      },
    },
  })
}

/** Hard cap GitHub's "Get repository content" endpoint puts on a directory
 *  listing. Past this many entries it truncates, silently: no error, no flag. */
const CONTENTS_API_MAX_FILES = 1000

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

type GitHubError = Error & { status?: number; response?: { data?: { message?: string; code?: string } } }

/** A 401 from the Worker without a session, or from GitHub with a dead token. */
function unauthorizedResponse(error: unknown): Response | null {
  const e = error as GitHubError
  if (e?.status !== 401) return null
  if (e.response?.data?.code === 'NO_SESSION') {
    return json({ error: 'Unauthorized' }, 401)
  }
  return json(
    { error: 'GitHub token invalid or expired. Please sign in again.', code: 'TOKEN_INVALID' },
    401,
  )
}

async function listRepos(octokit: Octokit, params: URLSearchParams): Promise<Response> {
  const page = Math.max(1, Number(params.get('page')) || 1)
  try {
    const [{ data: user }, reposResponse] = await Promise.all([
      octokit.users.getAuthenticated(),
      octokit.repos.listForAuthenticatedUser({
        sort: 'updated',
        per_page: 100,
        page,
        affiliation: 'owner,collaborator,organization_member',
      }),
    ])
    const lastPage =
      Number(reposResponse.headers.link?.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/)?.[1]) || page
    const repos = reposResponse.data
      .map((repo) => ({ ...repo, isOrg: repo.owner.login !== user.login }))
      .sort((a, b) => {
        const dateA = a.updated_at ? new Date(a.updated_at).getTime() : 0
        const dateB = b.updated_at ? new Date(b.updated_at).getTime() : 0
        return dateB - dateA
      })
    return json({
      page,
      lastPage,
      repos: repos.map((repo) => ({
        id: repo.id,
        name: repo.name,
        fullName: repo.full_name,
        owner: repo.owner.login,
        defaultBranch: repo.default_branch,
        private: repo.private,
        updatedAt: repo.updated_at,
        description: repo.description,
        isOrg: repo.isOrg,
      })),
    })
  } catch (error) {
    const reauth = unauthorizedResponse(error)
    if (reauth) return reauth
    console.error('Error fetching repositories:', error)
    return json(
      { error: 'Failed to fetch repositories', details: error instanceof Error ? error.message : 'Unknown error' },
      500,
    )
  }
}

async function listBranches(octokit: Octokit, params: URLSearchParams): Promise<Response> {
  const owner = params.get('owner')
  const repo = params.get('repo')
  if (!owner || !repo) return json({ error: 'Owner and repo are required' }, 400)
  try {
    const [{ data: repoInfo }, { data: branchList }] = await Promise.all([
      octokit.repos.get({ owner, repo }),
      octokit.repos.listBranches({ owner, repo, per_page: 100 }),
    ])
    return json({
      defaultBranch: repoInfo.default_branch,
      branches: branchList.map((b) => ({ name: b.name, protected: b.protected })),
    })
  } catch (error) {
    const reauth = unauthorizedResponse(error)
    if (reauth) return reauth
    const status = (error as GitHubError)?.status ?? 500
    return json(
      { error: 'Failed to fetch branches', details: error instanceof Error ? error.message : 'Unknown error', status },
      status,
    )
  }
}

async function searchFiles(octokit: Octokit, params: URLSearchParams): Promise<Response> {
  const owner = params.get('owner')
  const repo = params.get('repo')
  const query = params.get('q') || ''
  const extension = params.get('extension') || 'xml'
  const ref = params.get('ref') || undefined
  if (!owner || !repo || !query) {
    return json({ error: 'Owner, repo, and query are required' }, 400)
  }
  try {
    // GitHub's search API does not match partial file names well, so list the
    // whole tree and filter here.
    const allFiles = await new GitHubTreeAPI(octokit).getFiles(owner, repo, '', true, ref)
    const q = query.toLowerCase()
    const filtered = allFiles.filter(
      (file) =>
        file.type === 'file' &&
        file.name.toLowerCase().endsWith(`.${extension}`) &&
        (file.name.toLowerCase().includes(q) || file.path.toLowerCase().includes(q)),
    )
    return json({ files: filtered.slice(0, 100), totalCount: filtered.length, incomplete: false, query })
  } catch (error) {
    const reauth = unauthorizedResponse(error)
    if (reauth) return reauth
    const status = (error as GitHubError)?.status ?? 500
    if (status === 403) {
      return json(
        { error: 'Search API rate limit exceeded', details: 'Please wait a moment before searching again' },
        429,
      )
    }
    return json(
      { error: 'Failed to search files', details: error instanceof Error ? error.message : 'Unknown error' },
      status,
    )
  }
}

async function listViaTreeApi(octokit: Octokit, owner: string, repo: string, path: string, ref?: string) {
  const files = await new GitHubTreeAPI(octokit).getFiles(owner, repo, path, false, ref)
  return { type: 'directory' as const, files, totalFiles: files.length, truncated: false, method: 'tree-api' as const }
}

async function getFiles(octokit: Octokit, params: URLSearchParams): Promise<Response> {
  const owner = params.get('owner')
  const repo = params.get('repo')
  const path = params.get('path') || ''
  const ref = params.get('ref') || undefined
  if (!owner || !repo) return json({ error: 'Owner and repo are required' }, 400)

  // Signed out, a file's body comes from raw.githubusercontent.com (free of the hourly API limit).
  if (isGitHubAnonymous() && path) {
    const raw = await readRawFile(owner, repo, path, ref).catch(() => null)
    if (raw) return json({ type: 'file', content: raw })
    if (looksLikeFile(path)) {
      return json({ error: 'Failed to fetch files', details: `Not found: ${path}`, status: 404 }, 404)
    }
  }

  try {
    try {
      const { data } = await octokit.repos.getContent({ owner, repo, path, ...(ref ? { ref } : {}) })
      if (!Array.isArray(data)) {
        // Past 1 MB the contents API leaves the content out (encoding "none"); it is in the blob.
        if (data.type === 'file' && !data.content && data.size > 0) {
          const { data: blob } = await octokit.git.getBlob({ owner, repo, file_sha: data.sha })
          return json({ type: 'file', content: { ...data, content: blob.content, encoding: 'base64' } })
        }
        return json({ type: 'file', content: data })
      }

      // The contents API caps a listing at CONTENTS_API_MAX_FILES without saying
      // so; a listing that lands on the cap is re-read through the tree API.
      if (data.length >= CONTENTS_API_MAX_FILES) {
        return json(await listViaTreeApi(octokit, owner, repo, path, ref))
      }
      const files = data.map((item) => ({
        name: item.name,
        path: item.path,
        type: item.type,
        size: item.size,
        sha: item.sha,
      }))
      return json({ type: 'directory', files, totalFiles: files.length, truncated: false, method: 'contents-api' })
    } catch (contentsError) {
      const e = contentsError as GitHubError
      if (e.status === 403 || e.message?.includes('too many files')) {
        return json(await listViaTreeApi(octokit, owner, repo, path, ref))
      }
      throw contentsError
    }
  } catch (error) {
    const reauth = unauthorizedResponse(error)
    if (reauth) return reauth
    const status = (error as GitHubError)?.status ?? 500
    return json(
      { error: 'Failed to fetch files', details: error instanceof Error ? error.message : 'Unknown error', status },
      status,
    )
  }
}

async function putFile(octokit: Octokit, body: string): Promise<Response> {
  const { owner, repo, path, content, message, sha, branch, squashConsecutive } = JSON.parse(body || '{}')
  if (!owner || !repo || !path || !content || !message) {
    return json({ error: 'Missing required fields' }, 400)
  }
  const targetBranch = typeof branch === 'string' && branch.trim() ? branch.trim() : undefined
  try {
    // Repeated saves of the same file fold into the previous commit.
    if (squashConsecutive) {
      const squashed = await commitReplacingPreviousSave(octokit, {
        owner,
        repo,
        path,
        content,
        message,
        sha,
        branch: targetBranch,
      }).catch(
        (error) => {
          if ((error as GitHubError)?.status === 401) throw error
          console.warn('Squashing the save failed; making a normal commit', error)
          return null
        },
      )
      if (squashed) return json({ commit: { sha: squashed.commitSha }, squashed: true })
    }
    const { data } = await octokit.repos.createOrUpdateFileContents({
      owner,
      repo,
      path,
      message,
      content: utf8ToBase64(content),
      sha,
      ...(targetBranch ? { branch: targetBranch } : {}),
    })
    return json({ commit: data.commit, content: data.content })
  } catch (error) {
    const reauth = unauthorizedResponse(error)
    if (reauth) return reauth
    // Surface GitHub's own reason (missing sha, no permission, ...).
    const e = error as GitHubError
    return json({ error: e?.response?.data?.message ?? e?.message ?? 'Failed to save file' }, e?.status ?? 500)
  }
}

/** Answer a `/api/github/...` request in the browser. */
export async function handleGitHubRoute(
  url: URL,
  init: RequestInit = {},
  octokit: Octokit = browserOctokit(url.origin),
): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase()
  const route = url.pathname.replace(/\/+$/, '')
  if (route === '/api/github/repos' && method === 'GET') return listRepos(octokit, url.searchParams)
  if (route === '/api/github/branches' && method === 'GET') return listBranches(octokit, url.searchParams)
  if (route === '/api/github/search' && method === 'GET') return searchFiles(octokit, url.searchParams)
  if (route === '/api/github/files' && method === 'GET') return getFiles(octokit, url.searchParams)
  if (route === '/api/github/files' && method === 'PUT') return putFile(octokit, String(init.body ?? ''))
  return json({ error: `No such route: ${method} ${route}` }, 404)
}

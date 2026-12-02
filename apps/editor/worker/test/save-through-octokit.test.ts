// Saves go through the real Octokit instance from browserOctokit(), and every
// request it sends is checked against the API Worker's own rules (allowlist +
// CSRF header). On 2026-11-14 both failed in production while hand-built test
// requests passed: Octokit encodes `/` in parameters, and its constructor
// ignored the `headers` option. See docs/notes/vite-spa.md.

import { browserOctokit, handleGitHubRoute, CSRF_HEADER } from '@/lib/github-routes'
import { isAllowed } from '../src/gh'

const ORIGIN = 'https://tei-editor.example'
const PATH = 'docs/test.xml'
const MESSAGE = 'Update docs/test.xml'
const SHA = (c: string) => c.repeat(40)

interface Seen {
  method: string
  path: string
  search: string
  csrf: string | null
  body?: unknown
}

/** A fake GitHub behind a fake API Worker: refuses what the real Worker would. */
function installFakeGitHub(opts: { squashable: boolean; branch?: string }) {
  const targetBranch = opts.branch ?? 'main'
  const seen: Seen[] = []
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = (init?.method ?? 'GET').toUpperCase()
    const path = url.pathname.slice('/api/gh'.length)
    const csrf = new Headers(init?.headers).get(CSRF_HEADER)
    let parsedBody: unknown
    if (typeof init?.body === 'string') {
      try {
        parsedBody = JSON.parse(init.body)
      } catch {
        parsedBody = init.body
      }
    }
    seen.push({ method, path, search: url.search, csrf, body: parsedBody })

    if (!isAllowed(method, path)) return Response.json({ error: 'Not allowed', path }, { status: 403 })
    if (method !== 'GET' && csrf !== '1') return Response.json({ error: 'Forbidden' }, { status: 403 })

    const p = path.replace(/%2f/gi, '/')
    const ok = (data: unknown, status = 200) => Response.json(data, { status })
    if (method === 'GET' && p === '/repos/o/r') return ok({ default_branch: 'main' })
    if (method === 'GET' && p === '/repos/o/r/branches')
      return ok([{ name: 'main', protected: true }, { name: 'feat/trial', protected: false }])
    if (method === 'GET' && p === `/repos/o/r/git/ref/heads/${targetBranch}`) return ok({ object: { sha: SHA('a') } })
    if (method === 'GET' && p === `/repos/o/r/commits/${SHA('a')}`)
      return ok({
        parents: [{ sha: SHA('p') }],
        author: { login: 'me' },
        files: [{ filename: opts.squashable ? PATH : 'other.xml', sha: SHA('b') }],
        commit: { message: MESSAGE, tree: { sha: SHA('t') }, committer: { date: new Date(Date.now() - 60_000).toISOString() } },
      })
    if (method === 'GET' && p === '/user') return ok({ login: 'me' })
    if (method === 'POST' && p === '/repos/o/r/git/trees') return ok({ sha: SHA('c') }, 201)
    if (method === 'POST' && p === '/repos/o/r/git/commits') return ok({ sha: SHA('d') }, 201)
    if (method === 'PATCH' && p === `/repos/o/r/git/refs/heads/${targetBranch}`) return ok({ object: { sha: SHA('d') } })
    if (method === 'PUT' && p === `/repos/o/r/contents/${PATH}`)
      return ok({ commit: { sha: SHA('e') }, content: { sha: SHA('f') } })
    return ok({ message: 'Not Found' }, 404)
  }) as typeof fetch
  return seen
}

function save(squashConsecutive: boolean, branch?: string) {
  const body = JSON.stringify({
    owner: 'o',
    repo: 'r',
    path: PATH,
    content: '<TEI/>',
    message: MESSAGE,
    sha: SHA('b'),
    ...(branch ? { branch } : {}),
    squashConsecutive,
  })
  return handleGitHubRoute(new URL(`${ORIGIN}/api/github/files`), { method: 'PUT', body }, browserOctokit(ORIGIN))
}

describe('saving through browserOctokit and the Worker rules', () => {
  const realFetch = global.fetch
  afterEach(() => {
    global.fetch = realFetch
  })

  it('squash-save passes the allowlist and replaces the previous commit', async () => {
    const seen = installFakeGitHub({ squashable: true })
    const res = await save(true)
    expect(seen.filter((s) => s.method !== 'GET')).toHaveLength(3)
    expect(seen.every((s) => isAllowed(s.method, s.path))).toBe(true)
    expect(await res.json()).toEqual({ commit: { sha: SHA('d') }, squashed: true })
  })

  it('normal save sends the CSRF header', async () => {
    const seen = installFakeGitHub({ squashable: true })
    const res = await save(false)
    expect(res.status).toBe(200)
    expect(seen).toMatchObject([{ method: 'PUT', path: '/repos/o/r/contents/docs%2Ftest.xml', csrf: '1' }])
  })

  it('falls back to a normal commit when the head is not a previous save', async () => {
    const seen = installFakeGitHub({ squashable: false })
    const res = await save(true)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ commit: { sha: SHA('e') } })
    expect(seen.at(-1)).toMatchObject({ method: 'PUT', csrf: '1' })
    expect(seen.every((s) => s.csrf === '1')).toBe(true)
  })

  it('squash-saves to a non-default branch with slashes without touching main', async () => {
    const seen = installFakeGitHub({ squashable: true, branch: 'feat/trial' })
    const res = await save(true, 'feat/trial')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ commit: { sha: SHA('d') }, squashed: true })
    expect(seen.every((s) => isAllowed(s.method, s.path))).toBe(true)
    expect(seen.some((s) => s.path.includes('heads%2Fmain') || s.path.includes('heads/main'))).toBe(false)
    expect(seen.some((s) => s.method === 'PATCH' && s.path.replace(/%2f/gi, '/') === '/repos/o/r/git/refs/heads/feat/trial')).toBe(true)
  })

  it('normal save forwards branch in the PUT payload when specified', async () => {
    const seen = installFakeGitHub({ squashable: false, branch: 'feat/trial' })
    const res = await save(true, 'feat/trial')
    expect(res.status).toBe(200)
    const putCall = seen.find((s) => s.method === 'PUT')
    expect(putCall?.body).toMatchObject({ branch: 'feat/trial' })
  })

  it('lists branches through the Worker allowlist', async () => {
    const seen = installFakeGitHub({ squashable: true })
    const res = await handleGitHubRoute(
      new URL(`${ORIGIN}/api/github/branches?owner=o&repo=r`),
      { method: 'GET' },
      browserOctokit(ORIGIN),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      defaultBranch: 'main',
      branches: [
        { name: 'main', protected: true },
        { name: 'feat/trial', protected: false },
      ],
    })
    expect(seen.every((s) => isAllowed(s.method, s.path))).toBe(true)
  })
})

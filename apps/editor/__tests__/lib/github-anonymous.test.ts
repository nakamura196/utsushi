import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Octokit } from '@octokit/rest'
import {
  gitBlobSha,
  looksLikeFile,
  rateLimitResetOf,
  rawUrl,
  readRawFile,
  setGitHubAnonymous,
} from '@/lib/github-anonymous'
import { base64ToUtf8 } from '@/lib/base64'
import { handleGitHubRoute } from '@/lib/github-routes'
import { webcrypto } from 'node:crypto'

// jsdom has no crypto.subtle; browsers have it on https and localhost.
if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })

// vitest.setup.js replaces the global Response with a stub, so raw.githubusercontent.com answers are built here.
const rawAnswer = (body: string, status = 200) =>
  ({ ok: status >= 200 && status < 300, status, arrayBuffer: async () => new TextEncoder().encode(body).buffer }) as unknown as Response

describe('rawUrl', () => {
  it('uses HEAD for the default branch and refs/heads for a named one', () => {
    expect(rawUrl('o', 'r', 'a b/c.xml')).toBe('https://raw.githubusercontent.com/o/r/HEAD/a%20b/c.xml')
    expect(rawUrl('o', 'r', 'c.xml', 'feat/x')).toBe('https://raw.githubusercontent.com/o/r/refs/heads/feat/x/c.xml')
  })
})

describe('gitBlobSha', () => {
  it('matches git hash-object', async () => {
    expect(await gitBlobSha(new Uint8Array())).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391')
    expect(await gitBlobSha(new TextEncoder().encode('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a')
  })
})

describe('rateLimitResetOf', () => {
  const res = (status: number, h: Record<string, string>) => ({ status, headers: new Headers(h) })
  it('reads the reset time only when the limit is used up', () => {
    expect(rateLimitResetOf(res(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' }))).toEqual(
      new Date(1800000000 * 1000),
    )
    expect(rateLimitResetOf(res(403, { 'x-ratelimit-remaining': '0' }))).toBeNull()
    expect(rateLimitResetOf(res(403, { 'x-ratelimit-remaining': '12' }))).toBeUndefined()
    expect(rateLimitResetOf(res(200, { 'x-ratelimit-remaining': '0' }))).toBeUndefined()
  })
})

describe('readRawFile', () => {
  it('returns the contents API shape, with the blob sha', async () => {
    const fetcher = vi.fn(async () => rawAnswer('<TEI>あ</TEI>')) as unknown as typeof fetch
    const file = await readRawFile('o', 'r', 'd/p.xml', undefined, fetcher)
    expect(file).toMatchObject({ type: 'file', name: 'p.xml', path: 'd/p.xml', encoding: 'base64' })
    expect(base64ToUtf8(file!.content)).toBe('<TEI>あ</TEI>')
    expect(file!.sha).toBe(await gitBlobSha(new TextEncoder().encode('<TEI>あ</TEI>')))
  })
  it('is null for a missing file, and does not ask for the repository root', async () => {
    const fetcher = vi.fn(async () => rawAnswer('404', 404)) as unknown as typeof fetch
    expect(await readRawFile('o', 'r', 'x.xml', undefined, fetcher)).toBeNull()
    expect(await readRawFile('o', 'r', '', undefined, fetcher)).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('looksLikeFile', () => {
  it('knows the app files by extension', () => {
    expect(looksLikeFile('.tei-editor.json')).toBe(true)
    expect(looksLikeFile('books/a.XML')).toBe(true)
    expect(looksLikeFile('books')).toBe(false)
  })
})

describe('/api/github/files signed out', () => {
  afterEach(() => {
    setGitHubAnonymous(false)
    vi.unstubAllGlobals()
  })
  const octokitWith = (getContent: () => Promise<unknown>) =>
    ({ repos: { getContent: vi.fn(getContent) } }) as unknown as Octokit
  const route = (path: string) => new URL(`http://localhost/api/github/files?owner=o&repo=r&path=${path}`)

  it('reads a file from raw without the API', async () => {
    setGitHubAnonymous(true)
    vi.stubGlobal('fetch', vi.fn(async () => rawAnswer('<TEI/>')))
    const octokit = octokitWith(async () => ({ data: {} }))
    const res = await handleGitHubRoute(route('p.xml'), {}, octokit)
    const body = await res.json()
    expect(body.type).toBe('file')
    expect(base64ToUtf8(body.content.content)).toBe('<TEI/>')
    expect(octokit.repos.getContent).not.toHaveBeenCalled()
  })

  it('answers 404 for a missing config file without spending an API call', async () => {
    setGitHubAnonymous(true)
    vi.stubGlobal('fetch', vi.fn(async () => rawAnswer('', 404)))
    const octokit = octokitWith(async () => ({ data: {} }))
    const res = await handleGitHubRoute(route('.tei-editor.json'), {}, octokit)
    expect(res.status).toBe(404)
    expect(octokit.repos.getContent).not.toHaveBeenCalled()
  })

  it('lists a directory through the API', async () => {
    setGitHubAnonymous(true)
    vi.stubGlobal('fetch', vi.fn(async () => rawAnswer('', 404)))
    const octokit = octokitWith(async () => ({ data: [{ name: 'a.xml', path: 'd/a.xml', type: 'file', size: 1, sha: 's' }] }))
    const body = await (await handleGitHubRoute(route('d'), {}, octokit)).json()
    expect(body.type).toBe('directory')
    expect(body.files).toHaveLength(1)
  })
})

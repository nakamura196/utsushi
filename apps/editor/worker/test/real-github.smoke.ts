// Save and squash-save against real GitHub, through a local `wrangler dev`.
// Not part of `pnpm test`. Run before deploying the API Worker:
//
//   pnpm smoke:api        (see worker/scripts/smoke.zsh)
//
// It drives the browser-side save code (lib/github-routes.ts, the real Octokit
// instance) against the real Worker runtime, with a session cookie sealed the
// same way the OAuth callback seals it. Writes two commits (folded into one)
// to SMOKE_REPO, which must be a throwaway test repository.

import { seal } from '../src/seal'
import { SESSION_COOKIE } from '../src/app'
import { browserOctokit, handleGitHubRoute } from '@/lib/github-routes'

const API = process.env.SMOKE_API ?? 'http://localhost:8787'
const APP_ORIGIN = process.env.SMOKE_APP_ORIGIN ?? 'http://localhost:3000'
const [OWNER, REPO] = (process.env.SMOKE_REPO ?? 'nakamura196/tei-iiif-editor-squash-test').split('/')
const PATH = process.env.SMOKE_PATH ?? 'docs/test.xml'
const { SESSION_KEY, GH_TOKEN } = process.env

const run = SESSION_KEY && GH_TOKEN ? describe : describe.skip

run(`real GitHub through wrangler dev (${OWNER}/${REPO})`, () => {
  const realFetch = global.fetch

  beforeAll(async () => {
    const cookie = `${SESSION_COOKIE}=${await seal(SESSION_KEY!, SESSION_COOKIE, { token: GH_TOKEN!, user: { login: 'smoke', name: null, email: null, image: null } }, 600)}`
    // What the browser adds by itself on a same-origin request.
    global.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      headers.set('cookie', cookie)
      headers.set('origin', APP_ORIGIN)
      return realFetch(input, { ...init, headers })
    }) as typeof fetch
  })
  afterAll(() => {
    global.fetch = realFetch
  })

  const octokit = () => browserOctokit(API)
  const call = (path: string, init?: RequestInit) => handleGitHubRoute(new URL(path, API), init, octokit())
  const message = `Smoke test ${new Date().toISOString()}`

  async function read(): Promise<{ text: string; sha: string }> {
    const res = await call(`/api/github/files?owner=${OWNER}&repo=${REPO}&path=${encodeURIComponent(PATH)}`)
    expect(res.status).toBe(200)
    const { content } = await res.json()
    return { text: Buffer.from(content.content, 'base64').toString('utf8'), sha: content.sha }
  }

  async function save(text: string, sha: string, squashConsecutive: boolean) {
    const res = await call('/api/github/files', {
      method: 'PUT',
      body: JSON.stringify({ owner: OWNER, repo: REPO, path: PATH, content: text, message, sha, squashConsecutive }),
    })
    const body = await res.json()
    if (res.status !== 200) throw new Error(`save ${res.status}: ${JSON.stringify(body)}`)
    return body
  }

  it('normal save, then a squash-save that replaces it', async () => {
    const before = await read()
    const first = await save(`${before.text.trimEnd()}\n<!-- ${message} (1) -->\n`, before.sha, false)
    expect(first.squashed).toBeUndefined()
    const { data: c1 } = await octokit().git.getCommit({ owner: OWNER, repo: REPO, commit_sha: first.commit.sha })

    const mid = await read()
    expect(mid.sha).toBe(first.content.sha)
    const second = await save(`${mid.text.trimEnd()}\n<!-- ${message} (2) -->\n`, mid.sha, true)
    expect(second.squashed).toBe(true)

    const { data: repo } = await octokit().repos.get({ owner: OWNER, repo: REPO })
    const { data: ref } = await octokit().git.getRef({ owner: OWNER, repo: REPO, ref: `heads/${repo.default_branch}` })
    expect(ref.object.sha).toBe(second.commit.sha)
    const { data: c2 } = await octokit().git.getCommit({ owner: OWNER, repo: REPO, commit_sha: second.commit.sha })
    // The squash commit took the first save's parent: one commit for the sitting.
    expect(c2.parents.map((p) => p.sha)).toEqual(c1.parents.map((p) => p.sha))
    expect((await read()).text).toContain(`${message} (2)`)
    console.log(JSON.stringify({ first: first.commit.sha, squashed: second.commit.sha, parent: c2.parents[0].sha }))
  }, 60_000)
})

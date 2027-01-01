import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Page, Route } from '@playwright/test'

// A small in-memory GitHub for the specs that run without a token: the sign-in session, the repository list,
// the contents API and the Git data API that `commitFiles` (lib/github-commit.ts) uses, so that a spec can
// press "Assign" and read back what was committed. Everything goes through the app's own `/api/gh/*` calls,
// which the browser makes with a mocked session; nothing leaves the machine.

export interface MockRepoInit {
  owner: string
  repo: string
  files: Record<string, string>
}

export interface MockCommit {
  repo: string
  message: string
  /** Paths whose content changed in this commit. */
  paths: string[]
}

const DEMO_IMAGES = join(__dirname, 'demo-images')

/**
 * The dummy page images (e2e/support/demo-images, made by scripts/make-demo-images.py) for the img.example.org host.
 *   /iiif/<book>/<n>/<region>/<size>/<rot>/<quality>.jpg   IIIF-style, any region and size gets the same picture
 *   /plain/<book>/<page>.jpg                               a plain image
 * There is no info.json: it answers 404, so a viewer must fall back to the plain image (lib/tile-fallback.ts).
 */
function serveDemoImage(route: Route) {
  const cors = { 'access-control-allow-origin': '*' }
  const path = new URL(route.request().url()).pathname
  const m = path.match(/^\/iiif\/([^/]+)\/([^/]+)\/[^/]+\/[^/]+\/[^/]+\/[^/.]+\.jpg$/)
  const p = path.match(/^\/plain\/([^/]+)\/([^/]+)\.jpg$/)
  const file = m ? `ocr-${m[1]}-${m[2]}.jpg` : p ? `ge-${p[1]}-${p[2]}.jpg` : null
  const full = file ? join(DEMO_IMAGES, file) : null
  if (!full || !existsSync(full)) return route.fulfill({ status: 404, headers: cors, body: 'not found' })
  return route.fulfill({ status: 200, headers: cors, contentType: 'image/jpeg', body: readFileSync(full) })
}

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64')
const unb64 = (s: string) => Buffer.from(s, 'base64').toString('utf8')
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

class MockRepo {
  trees = new Map<string, Record<string, string>>()
  commitTree = new Map<string, string>()
  blobs = new Map<string, string>()
  head = 'c0'
  n = 0
  constructor(
    readonly owner: string,
    readonly repo: string,
    files: Record<string, string>,
  ) {
    this.trees.set('t0', { ...files })
    this.commitTree.set('c0', 't0')
  }
  files(ref?: string | null): Record<string, string> {
    const sha = ref && this.commitTree.has(ref) ? ref : this.head
    return this.trees.get(this.commitTree.get(sha)!)!
  }
}

export class MockGitHub {
  readonly commits: MockCommit[] = []
  private readonly repos = new Map<string, MockRepo>()

  constructor(
    inits: MockRepoInit[],
    readonly user = 'tester',
    readonly collaborators = ['alice', 'bob', 'tester'],
  ) {
    for (const r of inits) this.repos.set(`${r.owner}/${r.repo}`, new MockRepo(r.owner, r.repo, r.files))
  }

  /** The current text of a file at the head of the default branch. */
  read(owner: string, repo: string, path: string): string | undefined {
    return this.repos.get(`${owner}/${repo}`)?.files()[path]
  }

  /** A commit by someone else, made without the page. */
  edit(owner: string, repo: string, path: string, change: (text: string) => string): void {
    const r = this.repos.get(`${owner}/${repo}`)!
    const n = ++r.n
    r.trees.set(`t${n}`, { ...r.files(), [path]: change(r.files()[path]) })
    r.commitTree.set(`c${n}`, `t${n}`)
    r.head = `c${n}`
  }

  async install(page: Page): Promise<void> {
    await page.route('**/api/auth/session', (route) =>
      json(route, { user: { login: this.user, name: 'Tester', email: null, image: null } }),
    )
    await page.route('https://img.example.org/**', serveDemoImage)
    await page.route('**/api/gh/**', (route) => this.handle(route))
  }

  private async handle(route: Route): Promise<void> {
    const req = route.request()
    const url = new URL(req.url())
    const p = decodeURIComponent(url.pathname).replace(/^\/api\/gh/, '')
    const method = req.method()
    if (p === '/user') return json(route, { login: this.user, id: 1 })
    if (p === '/user/repos') {
      return json(
        route,
        [...this.repos.values()].map((r, i) => ({
          id: i + 1,
          name: r.repo,
          full_name: `${r.owner}/${r.repo}`,
          owner: { login: r.owner },
          default_branch: 'main',
          private: false,
          updated_at: new Date(Date.now() - i * 60_000).toISOString(),
          description: null,
        })),
      )
    }
    const m = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(p)
    const repo = m ? this.repos.get(`${m[1]}/${m[2]}`) : undefined
    if (!m || !repo) return json(route, { message: `Not Found: ${p}` }, 404)
    const rel = m[3] ?? ''

    if (rel === '') return json(route, { default_branch: 'main', private: false, permissions: { admin: true, push: true, pull: true } })
    if (rel === '/branches') return json(route, [{ name: 'main', protected: false }])
    if (rel === '/collaborators') return json(route, this.collaborators.map((login) => ({ login })))

    if (rel.startsWith('/contents')) {
      const path = rel.replace(/^\/contents\/?/, '').replace(/\/$/, '')
      const files = repo.files(url.searchParams.get('ref'))
      if (method === 'PUT') {
        const body = req.postDataJSON() as { content: string; message: string }
        const n = ++repo.n
        repo.trees.set(`t${n}`, { ...files, [path]: unb64(body.content) })
        repo.commitTree.set(`c${n}`, `t${n}`)
        repo.head = `c${n}`
        this.commits.push({ repo: `${repo.owner}/${repo.repo}`, message: body.message, paths: [path] })
        return json(route, { commit: { sha: repo.head }, content: { path, sha: `blob-${path}` } })
      }
      if (path in files) {
        return json(route, { type: 'file', name: path.split('/').pop(), path, sha: `blob-${path}`, size: files[path].length, encoding: 'base64', content: b64(files[path]) })
      }
      const prefix = path ? `${path}/` : ''
      const children = new Map<string, 'file' | 'dir'>()
      for (const f of Object.keys(files)) {
        if (!f.startsWith(prefix)) continue
        const rest = f.slice(prefix.length)
        const slash = rest.indexOf('/')
        if (slash < 0) children.set(rest, 'file')
        else if (!children.has(rest.slice(0, slash))) children.set(rest.slice(0, slash), 'dir')
      }
      if (children.size === 0 && path) return json(route, { message: 'Not Found' }, 404)
      return json(
        route,
        [...children].map(([name, type]) => ({ name, path: `${prefix}${name}`, type, size: type === 'file' ? files[`${prefix}${name}`].length : 0, sha: `sha-${prefix}${name}` })),
      )
    }

    if (rel === '/git/ref/heads/main' || rel === '/git/refs/heads/main') {
      if (method === 'PATCH') {
        const body = req.postDataJSON() as { sha: string }
        repo.head = body.sha
      }
      return json(route, { ref: 'refs/heads/main', object: { sha: repo.head } })
    }
    const commitGet = /^\/git\/commits\/(.+)$/.exec(rel)
    if (commitGet && method === 'GET') return json(route, { sha: commitGet[1], tree: { sha: repo.commitTree.get(commitGet[1]) ?? 't0' } })
    if (rel === '/git/blobs' && method === 'POST') {
      const body = req.postDataJSON() as { content: string; encoding?: string }
      const sha = `b${++repo.n}`
      repo.blobs.set(sha, body.encoding === 'base64' ? unb64(body.content) : body.content)
      return json(route, { sha }, 201)
    }
    if (rel === '/git/trees' && method === 'POST') {
      const body = req.postDataJSON() as { base_tree: string; tree: { path: string; content?: string; sha?: string }[] }
      const next = { ...(repo.trees.get(body.base_tree) ?? {}) }
      for (const e of body.tree) next[e.path] = e.content ?? repo.blobs.get(e.sha ?? '') ?? ''
      const sha = `t${++repo.n}`
      repo.trees.set(sha, next)
      return json(route, { sha }, 201)
    }
    if (rel === '/git/commits' && method === 'POST') {
      const body = req.postDataJSON() as { message: string; tree: string; parents: string[] }
      const sha = `c${++repo.n}`
      repo.commitTree.set(sha, body.tree)
      const before = repo.trees.get(repo.commitTree.get(body.parents[0]) ?? 't0') ?? {}
      const after = repo.trees.get(body.tree) ?? {}
      this.commits.push({
        repo: `${repo.owner}/${repo.repo}`,
        message: body.message,
        paths: Object.keys(after).filter((f) => before[f] !== after[f]),
      })
      return json(route, { sha }, 201)
    }
    return json(route, { message: `Not Found: ${method} ${rel}` }, 404)
  }
}

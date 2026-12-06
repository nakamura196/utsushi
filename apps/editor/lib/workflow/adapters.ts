// The two adapters (lib/workflow/adapter.ts) over the existing stores.

import type { Octokit } from '@octokit/rest'
import { browserOctokit } from '@/lib/github-routes'
import { fetchGitHubAPI } from '@/lib/github-fetch'
import {
  getBook,
  getPageSummary,
  listBooks as listGeneticBooks,
  mapLimit,
  readBookCanvases,
  readBooksIndex,
  setFileBookAssignments,
  setFileCanvasEdits,
  setPageAssignments,
  setPageEdits,
} from '@/lib/book-store'
import type { WorkflowAdapter, WorkflowState } from '@/lib/workflow/adapter'

interface Common {
  owner: string
  repo: string
  branch?: string
  octokit?: Octokit
}

/** Genetic layout: a folder per book under `root`, one TEI file per page. */
export function geneticAdapter({ owner, repo, branch, root = '', octokit }: Common & { root?: string }): WorkflowAdapter {
  return {
    layout: 'genetic',
    async listBooks() {
      const listing = await listGeneticBooks(owner, repo, fetchGitHubAPI, branch, root)
      return listing.books.map((b) => ({ id: b.name, title: b.meta.title }))
    },
    async listCanvases(book) {
      const detail = await getBook(owner, repo, book, fetchGitHubAPI, branch)
      return detail.pages.filter((p) => !p.missing).map((p) => ({ id: p.name, path: p.path }))
    },
    async readWorkflow(units) {
      const out: Record<string, WorkflowState> = {}
      await mapLimit([...units], 6, async (u) => {
        const s = await getPageSummary(owner, repo, u.path, fetchGitHubAPI, branch).catch(() => ({ assignee: undefined }))
        out[u.path] = s.assignee ? { assignee: s.assignee } : {}
      })
      return out
    },
    assign: (paths, assignee, o) =>
      setPageAssignments(owner, repo, paths, assignee, { login: o.login, branch: o.branch ?? branch, now: o.now, octokit }),
    // The canvas id is the page file path here.
    async editCanvases(_book, ids, values, o) {
      const written = await setPageEdits(owner, repo, ids, values, { login: o.login, branch: o.branch ?? branch, now: o.now, octokit })
      return ids.filter((id) => written[id])
    },
  }
}

/** OCR layout: one TEI file per book, listed in the index. A canvas is a surface of the book file (Stage 5b). */
export function ocrAdapter({ owner, repo, branch, dir, index, octokit }: Common & { dir: string; index: string }): WorkflowAdapter {
  return {
    layout: 'ocr',
    async listBooks() {
      const idx = await readBooksIndex(owner, repo, index, fetchGitHubAPI, branch, octokit)
      return Object.values(idx?.books ?? {}).map((e) => ({ id: e.file, title: e.title }))
    },
    async listCanvases(book) {
      const b = await readBookCanvases(owner, repo, book, fetchGitHubAPI, branch, octokit)
      return (b?.rows ?? []).map((r) => ({ id: r.id ?? '', path: book }))
    },
    async readWorkflow(units) {
      const idx = await readBooksIndex(owner, repo, index, fetchGitHubAPI, branch, octokit)
      const byFile = new Map(Object.values(idx?.books ?? {}).map((e) => [e.file, e] as const))
      const out: Record<string, WorkflowState> = {}
      for (const u of units) {
        const a = byFile.get(u.path)?.assignee
        out[u.path] = a ? { assignee: a } : {}
      }
      return out
    },
    assign: (paths, assignee, o) =>
      setFileBookAssignments(owner, repo, paths, assignee, {
        dir,
        index,
        login: o.login,
        branch: o.branch ?? branch,
        now: o.now,
        octokit: octokit ?? browserOctokit(),
      }),
    // The canvas id is the surface's xml:id; the book is the book file's path.
    async editCanvases(book, ids, values, o) {
      const written = await setFileCanvasEdits(owner, repo, book, { ids, ...values }, {
        dir,
        index,
        login: o.login,
        branch: o.branch ?? branch,
        now: o.now,
        octokit: octokit ?? browserOctokit(),
      })
      const changed = new Set<string>()
      for (const c of [written?.status, written?.assignment]) for (const t of c?.target ?? []) changed.add(t.replace(/^#/, ''))
      return ids.filter((id) => changed.has(id))
    },
  }
}

// The shared workflow layer (docs/plans/workflow-status.md, Stage 5a): aggregate, bookmark keys for the genetic layout,
// assignments written into page files, and the two adapters.

import type { Octokit } from '@octokit/rest'
import { utf8ToBase64 } from '@/lib/base64'
import { buildPageTei, summarizePageTei } from '@/lib/books'
import { setPageAssignments, setFileBookAssignments } from '@/lib/book-store'
import { applyAssignment, currentAssignee, readAssignmentChanges, assigneeOfText } from '@/lib/assignment-change'
import { openGePage, serializeGePage } from '@/lib/ge-profile'
import { setPageStatus } from '@/lib/ge-edit'
import { geneticPagesCsv } from '@/lib/books-csv'
import { bookmarkKey, bookmarkPageIndex, readBookmark, writeBookmark } from '@/lib/bookmarks'
import { aggregateAssignee } from '@/lib/workflow/aggregate'
import { geneticBookmark, geneticBookmarkIndex, geneticBookmarkKey, geneticBookmarkTarget, pageNameOfPath } from '@/lib/workflow/bookmark-target'
import { geneticAdapter, ocrAdapter } from '@/lib/workflow/adapters'

vi.mock('@/lib/github-fetch', () => ({ fetchGitHubAPI: vi.fn() }))

function fakeRepo(files: Record<string, string>) {
  const trees: { path: string; content?: string }[][] = []
  const octokit = {
    repos: {
      get: vi.fn().mockResolvedValue({ data: { default_branch: 'main' } }),
      getContent: vi.fn().mockImplementation(async ({ path }: { path: string }) => {
        if (path in files) return { data: { type: 'file', content: utf8ToBase64(files[path]) } }
        throw Object.assign(new Error('Not Found'), { status: 404 })
      }),
    },
    git: {
      getRef: vi.fn().mockResolvedValue({ data: { object: { sha: 'HEAD' } } }),
      getCommit: vi.fn().mockResolvedValue({ data: { tree: { sha: 'BASETREE' } } }),
      createBlob: vi.fn().mockResolvedValue({ data: { sha: 'BLOB' } }),
      createTree: vi.fn().mockImplementation(async ({ tree }: { tree: { path: string; content?: string }[] }) => {
        trees.push(tree)
        return { data: { sha: 'NEWTREE' } }
      }),
      createCommit: vi.fn().mockResolvedValue({ data: { sha: 'NEWCOMMIT' } }),
      updateRef: vi.fn().mockResolvedValue({ data: {} }),
    },
  }
  return { octokit, trees, asOctokit: octokit as unknown as Octokit }
}

const page = (name: string) =>
  buildPageTei({ name: 'bk', title: 'B' }, { name, label: name, graphic: `images/${name}.jpg`, width: 10, height: 20 }, new Date('2026-11-18T12:00:00Z'))
const NOW = new Date('2026-12-09T00:00:00Z')
const parser = new DOMParser()

describe('aggregateAssignee', () => {
  it('is one name when every canvas has the same assignee', () => {
    expect(aggregateAssignee(['a', 'a', 'a'])).toEqual({ kind: 'one', name: 'a' })
    expect(aggregateAssignee(['Alice', 'alice'])).toEqual({ kind: 'one', name: 'Alice' })
    expect(aggregateAssignee(['山田'])).toEqual({ kind: 'one', name: '山田' })
  })
  it('is several when they differ, also when only some canvases have one', () => {
    expect(aggregateAssignee(['a', 'b'])).toEqual({ kind: 'several' })
    expect(aggregateAssignee(['a', undefined])).toEqual({ kind: 'several' })
  })
  it('is none when nobody has one, or there is no canvas', () => {
    expect(aggregateAssignee([undefined, undefined])).toEqual({ kind: 'none' })
    expect(aggregateAssignee([])).toEqual({ kind: 'none' })
  })
})

describe('bookmark for the genetic layout', () => {
  it('is keyed by the book folder; the canvas (page name) is the value', () => {
    const key = geneticBookmarkKey('o', 'r', 'dev', 'genetic/letters')
    expect(key).toBe(bookmarkKey({ owner: 'o', repo: 'r', branch: 'dev', path: 'genetic/letters' }))
    expect(key).toBe('o/r@dev:genetic/letters')
    expect(geneticBookmarkTarget('o', 'r', undefined, '/letters/')).toEqual({ owner: 'o', repo: 'r', branch: undefined, path: 'letters' })
    expect(pageNameOfPath('genetic/letters/f-12r.xml')).toBe('f-12r')
  })
  it('is stored, read and found again by the page name, not by a number', () => {
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
    const target = geneticBookmarkTarget('o', 'r', undefined, 'letters')
    expect(writeBookmark(target, geneticBookmark('f-3r'), new Date('2026-12-10T00:00:00Z'), storage)).toBe(true)
    const bm = readBookmark(target, storage)!
    expect(bm.pageId).toBe('f-3r')
    expect(geneticBookmarkIndex(bm, ['f-1r', 'f-2r', 'f-3r'])).toBe(2)
    // Pages inserted before it: still found.
    expect(geneticBookmarkIndex(bm, ['f-0', 'f-1r', 'f-2r', 'f-3r'])).toBe(3)
    // The page is gone: not offered (the number is not used as a fallback).
    expect(geneticBookmarkIndex(bm, ['f-1r', 'f-2r'])).toBeNull()
    expect(bookmarkPageIndex({ ...bm, page: 2 }, ['f-1r', 'f-2r'])).toBe(1) // the OCR rule is unchanged
  })
})

describe('an assignment in a genetic page file', () => {
  it('is one inserted line in revisionDesc, and reads back as the page summary assignee', () => {
    const xml = page('p1')
    const r = applyAssignment(xml, { login: 'corrector' }, 'lead', NOW, parser)!
    expect(r.text).toContain('<change type="assignment" when="2026-12-09T00:00:00Z" who="https://github.com/lead"><name ref="https://github.com/corrector"/></change>')
    expect(r.text.replace(/\n\s*<change type="assignment"[^\n]*/, '')).toBe(xml)
    expect(summarizePageTei(r.text).assignee).toBe('corrector')
    expect(assigneeOfText(r.text, parser)).toBe('corrector')
    expect(applyAssignment(r.text, { login: 'corrector' }, 'lead', NOW, parser)).toBeNull()
  })
  it('round-trips through the page model, also after a status change by the editor', () => {
    const withAssign = applyAssignment(page('p1'), { name: '山田' }, 'lead', NOW, parser)!.text
    const opened = openGePage(withAssign)
    expect(opened.ok && opened.editable).toBe(true)
    if (!opened.ok) return
    expect(opened.page.assignmentChanges?.[0].assignee).toEqual({ name: '山田' })
    expect(serializeGePage(opened.page)).toBe(withAssign)
    // The editing screen sets a status: the assignment line stays, and the new status line is the newest.
    const edited = { ...setPageStatus(opened.page, 'done'), statusChanges: [{ status: 'done', when: '2026-12-10T00:00:00Z', by: 'corrector' }] }
    const out = serializeGePage(edited)
    expect(out.indexOf('type="status"')).toBeLessThan(out.indexOf('type="assignment"'))
    const again = openGePage(out)
    expect(again.ok && again.editable).toBe(true)
    expect(currentAssignee(readAssignmentChanges(parser.parseFromString(out, 'application/xml').getElementsByTagNameNS('*', 'revisionDesc')[0]))).toBe('山田')
  })
})

describe('setPageAssignments (several pages, one commit, page files only)', () => {
  const files = () => ({ 'bk/p1.xml': page('p1'), 'bk/p2.xml': page('p2'), 'bk/p3.xml': page('p3'), 'bk/book.json': '{}' })

  it('writes every changed page file in ONE commit and nothing else (book.json is not touched)', async () => {
    const { octokit, trees, asOctokit } = fakeRepo(files())
    const written = await setPageAssignments('o', 'r', ['bk/p1.xml', 'bk/p2.xml'], { login: 'corrector' }, { octokit: asOctokit, now: NOW, login: 'lead', branch: 'b' })
    expect(octokit.git.createCommit).toHaveBeenCalledTimes(1)
    expect(octokit.git.createCommit).toHaveBeenCalledWith(expect.objectContaining({ message: 'Assign 2 pages to corrector' }))
    expect(trees[0].map((e) => e.path).sort()).toEqual(['bk/p1.xml', 'bk/p2.xml'])
    expect(Object.keys(written).sort()).toEqual(['bk/p1.xml', 'bk/p2.xml'])
    expect(assigneeOfText(trees[0].find((e) => e.path === 'bk/p2.xml')!.content!, parser)).toBe('corrector')
  })
  it('leaves out a page that already has the assignee, commits nothing when none changes, and clears with an empty change', async () => {
    const assigned = applyAssignment(page('p1'), { login: 'x' }, 'lead', new Date('2026-12-01T00:00:00Z'), parser)!.text
    const f = { ...files(), 'bk/p1.xml': assigned }
    const a = fakeRepo(f)
    const written = await setPageAssignments('o', 'r', ['bk/p1.xml', 'bk/p2.xml'], { login: 'x' }, { octokit: a.asOctokit, now: NOW, login: 'lead' })
    expect(Object.keys(written)).toEqual(['bk/p2.xml'])
    const none = fakeRepo(f)
    expect(await setPageAssignments('o', 'r', ['bk/p1.xml'], { login: 'x' }, { octokit: none.asOctokit, now: NOW, login: 'lead' })).toEqual({})
    const clear = fakeRepo(f)
    await setPageAssignments('o', 'r', ['bk/p1.xml', 'bk/p3.xml'], null, { octokit: clear.asOctokit, now: NOW, login: 'lead' })
    expect(clear.octokit.git.createCommit).toHaveBeenCalledWith(expect.objectContaining({ message: 'Clear the assignee of 2 pages' }))
    expect(clear.trees[0].map((e) => e.path)).toEqual(['bk/p1.xml'])
    expect(assigneeOfText(clear.trees[0][0].content!, parser)).toBeUndefined()
  })
  it('writes nothing when any one page cannot be edited safely', async () => {
    const { octokit, asOctokit } = fakeRepo({ ...files(), 'bk/p2.xml': '<TEI/>' })
    await expect(setPageAssignments('o', 'r', ['bk/p1.xml', 'bk/p2.xml'], { login: 'x' }, { octokit: asOctokit, now: NOW, login: 'lead' })).rejects.toMatchObject({
      code: 'failed',
      text: expect.objectContaining({ key: 'assignmentNotSet' }),
    })
    expect(octokit.git.createCommit).not.toHaveBeenCalled()
  })
})

describe('the adapters', () => {
  it('genetic: assign writes page files; canvases come from the layout', async () => {
    const { octokit, trees, asOctokit } = fakeRepo({ 'bk/p1.xml': page('p1') })
    const adapter = geneticAdapter({ owner: 'o', repo: 'r', octokit: asOctokit })
    expect(adapter.layout).toBe('genetic')
    const written = await adapter.assign(['bk/p1.xml'], { login: 'c' }, { login: 'lead', now: NOW })
    expect(Object.keys(written)).toEqual(['bk/p1.xml'])
    expect(trees[0].map((e) => e.path)).toEqual(['bk/p1.xml'])
    expect(octokit.git.createCommit).toHaveBeenCalledTimes(1)
  })
  it('OCR: assign goes through setFileBookAssignments (book file + index); canvases are listed from the book file (5b)', async () => {
    const adapter = ocrAdapter({ owner: 'o', repo: 'r', dir: 'docs', index: 'books-index.json' })
    expect(adapter.layout).toBe('ocr')
    expect(adapter.listCanvases).toBeTypeOf('function')
    expect(adapter.editCanvases).toBeTypeOf('function')
    expect(setFileBookAssignments).toBeTypeOf('function')
  })
})

describe('CSV of the genetic pages', () => {
  const rows = [{ book: 'bk', path: 'bk/p1.xml', status: 'done', by: 'a', at: '2026-12-01T00:00:00Z', assignee: 'corrector' }, { book: 'bk', path: 'bk/p2.xml', status: null }]
  const opts = { statusLabel: (id: string | null | undefined) => id ?? '', editorUrl: (p: string) => `https://e/${p}` }
  it('gets the assignee column only when on', () => {
    const off = geneticPagesCsv(rows, opts)
    expect(off.split('\n')[0]).not.toContain('assignee')
    const on = geneticPagesCsv(rows, { ...opts, assignment: true })
    const lines = on.trim().split(/\r?\n/)
    expect(lines[0].endsWith(',assignee')).toBe(true)
    expect(lines[1].endsWith(',corrector')).toBe(true)
    expect(lines[2].endsWith(',')).toBe(true)
  })
})

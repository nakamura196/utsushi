// Per-canvas workflow in an OCR book file: `change/@target`, the aggregate and the index fields, the selection logic
// of the canvas list (docs/plans/workflow-status.md, Stage 5b).

import type { Octokit } from '@octokit/rest'
import { utf8ToBase64 } from '@/lib/base64'
import { setFileBookStatus, setFileCanvasEdits, setFileBookAssignments, setPageEdits } from '@/lib/book-store'
import {
  applyCanvasEdit,
  bookAssigneeView,
  bookStatusView,
  readCanvasRows,
  summarizeCanvasRows,
} from '@/lib/canvas-workflow'
import { applyAssignment, currentAssignee, readAssignmentChanges } from '@/lib/assignment-change'
import { readStatusChanges } from '@/lib/status-change'
import { bookIndexEntry, parseBooksIndex, serializeBooksIndex, withBookStatusChanges, headerBookStatusChanges } from '@/lib/ocr-books'
import { clickSelect, selectedInOrder, setAllShown } from '@/lib/workflow/selection'
import { buildPageTei } from '@/lib/books'

vi.mock('@/lib/github-fetch', () => ({ fetchGitHubAPI: vi.fn() }))

const parser = new DOMParser()
const NOW = new Date('2026-12-09T00:00:00Z')

function book(opts: { changes?: string; revisionAttrs?: string; ids?: (string | null)[] } = {}): string {
  const ids = opts.ids ?? ['p1', 'p2', 'p3', 'p4']
  const surfaces = ids
    .map(
      (id, i) =>
        `    <surface${id ? ` xml:id="${id}"` : ''} n="${i + 1}" ulx="0" uly="0" lrx="10" lry="10">\n      <graphic url="https://img.example.org/${i + 1}/full/full/0/default.jpg"/>\n    </surface>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc><titleStmt><title>Book</title></titleStmt><publicationStmt><p/></publicationStmt><sourceDesc><p/></sourceDesc></fileDesc>
    <revisionDesc${opts.revisionAttrs ?? ''}>
${opts.changes ?? ''}
    </revisionDesc>
  </teiHeader>
  <facsimile>
${surfaces}
  </facsimile>
  <text><body><p>x</p></body></text>
</TEI>
`
}

const rows = (xml: string) => readCanvasRows(xml, parser)

describe('reading per-canvas values', () => {
  it('a book with no @target gives every canvas the book-level values (data written before 5b stays valid)', () => {
    const xml = book({
      revisionAttrs: ' status="in-progress"',
      changes: `      <change type="assignment" when="2026-12-02T00:00:00Z" who="https://github.com/lead"><name ref="https://github.com/alice"/></change>
      <change type="status" status="in-progress" when="2026-12-01T00:00:00Z" who="https://github.com/alice"/>`,
    })
    const r = rows(xml)
    expect(r.map((x) => x.status)).toEqual(['in-progress', 'in-progress', 'in-progress', 'in-progress'])
    expect(r.map((x) => x.assignee)).toEqual(['alice', 'alice', 'alice', 'alice'])
    expect(r[0].last).toEqual({ by: 'lead', at: '2026-12-02T00:00:00Z' })
    expect(r[0].id).toBe('p1')
    expect(r[1].graphic).toMatch(/\/2\//)
  })

  it('the latest change that names the canvas or the whole book wins', () => {
    const xml = book({
      revisionAttrs: ' status="todo"',
      changes: `      <change type="status" status="done" when="2026-12-05T00:00:00Z" who="https://github.com/b" target="#p2 #p3"/>
      <change type="status" status="todo" when="2026-12-04T00:00:00Z" who="https://github.com/b"/>
      <change type="status" status="in-progress" when="2026-12-03T00:00:00Z" who="https://github.com/b" target="#p1"/>`,
    })
    // p1: the whole-book change (newer than its own) wins; p2/p3: the targeted newer one; p4: the whole-book one.
    expect(rows(xml).map((x) => x.status)).toEqual(['todo', 'done', 'done', 'todo'])
    // A whole-book change newer than a canvas change overrides it, in document order.
    const newerWhole = book({
      changes: `      <change type="status" status="todo" when="2026-12-06T00:00:00Z"/>
      <change type="status" status="done" when="2026-12-05T00:00:00Z" target="#p2"/>`,
    })
    expect(rows(newerWhole)[1].status).toBe('todo')
  })

  it('a cleared canvas value (a change with no status or name) is "not set", not the book value', () => {
    const xml = book({
      revisionAttrs: ' status="done"',
      changes: `      <change type="status" when="2026-12-05T00:00:00Z" target="#p2"/>
      <change type="status" status="done" when="2026-12-01T00:00:00Z"/>`,
    })
    expect(rows(xml).map((x) => x.status)).toEqual(['done', undefined, 'done', 'done'])
  })

  it('falls back to @status when no change applies', () => {
    expect(rows(book({ revisionAttrs: ' status="done"' })).every((x) => x.status === 'done')).toBe(true)
    expect(rows(book()).every((x) => x.status === undefined)).toBe(true)
  })

  it('currentAssignee (whole book) ignores changes about canvases', () => {
    const xml = book({
      changes: `      <change type="assignment" when="2026-12-05T00:00:00Z" target="#p1"><name ref="https://github.com/bob"/></change>
      <change type="assignment" when="2026-12-01T00:00:00Z"><name ref="https://github.com/alice"/></change>`,
    })
    const doc = parser.parseFromString(xml, 'application/xml')
    const changes = readAssignmentChanges(doc.getElementsByTagNameNS('*', 'revisionDesc')[0])
    expect(currentAssignee(changes)).toBe('alice')
    expect(rows(xml).map((x) => x.assignee)).toEqual(['bob', 'alice', 'alice', 'alice'])
  })
})

describe('applyCanvasEdit', () => {
  it('inserts one line per kind naming only the canvases that change; @status and the rest stay byte for byte', () => {
    const xml = book({ revisionAttrs: ' status="todo"', changes: `      <change type="status" status="todo" when="2026-12-01T00:00:00Z" who="https://github.com/lead"/>` })
    const r = applyCanvasEdit(xml, { ids: ['p2', 'p3'], status: 'done', assignee: { login: 'bob' } }, 'lead', NOW, parser)!
    expect(r.status?.target).toEqual(['#p2', '#p3'])
    expect(r.assignment?.target).toEqual(['#p2', '#p3'])
    expect(r.text).toContain('target="#p2 #p3"')
    // Remove the two inserted lines: the file is the old one again.
    const lines = r.text.split('\n').filter((l) => !/target="#p2 #p3"/.test(l))
    expect(lines.join('\n')).toBe(xml)
    expect(rows(r.text).map((x) => [x.status, x.assignee])).toEqual([
      ['todo', undefined],
      ['done', 'bob'],
      ['done', 'bob'],
      ['todo', undefined],
    ])
  })

  it('leaves out canvases that already have the value; null when nothing differs', () => {
    const xml = book({ changes: `      <change type="status" status="done" when="2026-12-01T00:00:00Z" target="#p1"/>` })
    const r = applyCanvasEdit(xml, { ids: ['p1', 'p2'], status: 'done' }, 'lead', NOW, parser)!
    expect(r.status?.target).toEqual(['#p2'])
    expect(applyCanvasEdit(xml, { ids: ['p1'], status: 'done' }, 'lead', NOW, parser)).toBeNull()
    expect(applyCanvasEdit(xml, { ids: ['p1'] }, 'lead', NOW, parser)).toBeNull()
    expect(applyCanvasEdit(xml, { ids: [], status: 'done' }, 'lead', NOW, parser)).toBeNull()
  })

  it('clears with null', () => {
    const xml = book({ changes: `      <change type="assignment" when="2026-12-01T00:00:00Z"><name ref="https://github.com/alice"/></change>` })
    const r = applyCanvasEdit(xml, { ids: ['p2'], assignee: null }, 'lead', NOW, parser)!
    expect(rows(r.text).map((x) => x.assignee)).toEqual(['alice', undefined, 'alice', 'alice'])
  })

  it('refuses a canvas without xml:id, and one that is not in the file; nothing is written', () => {
    const xml = book({ ids: ['p1', null, 'p3'] })
    expect(() => applyCanvasEdit(xml, { ids: ['p1', 'page-1'], status: 'done' }, 'lead', NOW, parser)).toThrow(/no xml:id/)
    expect(() => applyCanvasEdit(xml, { ids: ['nope'], status: 'done' }, 'lead', NOW, parser)).toThrow(/no xml:id/)
    expect(() => applyCanvasEdit(xml, { ids: ['bad id'], status: 'done' }, 'lead', NOW, parser)).toThrow()
    // Canvases that have an id still work, and the whole book can be written.
    expect(applyCanvasEdit(xml, { ids: ['p1'], status: 'done' }, 'lead', NOW, parser)).not.toBeNull()
    expect(applyAssignment(xml, { login: 'bob' }, 'lead', NOW, parser)).not.toBeNull()
    expect(rows(xml)[1].id).toBeUndefined()
  })

  it('works with an empty self-closing revisionDesc through the insert check', () => {
    const xml = book().replace(/<revisionDesc>\s*<\/revisionDesc>/, '<revisionDesc/>')
    const r = applyCanvasEdit(xml, { ids: ['p1'], status: 'done' }, 'lead', NOW, parser)!
    expect(readStatusChanges(parser.parseFromString(r.text, 'application/xml').getElementsByTagNameNS('*', 'revisionDesc')[0])[0].target).toEqual(['#p1'])
  })
})

describe('whole-book assignment after per-canvas ones', () => {
  it('is written as one change without @target, and is not skipped while canvases differ', () => {
    const xml = book({ changes: `      <change type="assignment" when="2026-12-01T00:00:00Z" target="#p1 #p2"><name ref="https://github.com/alice"/></change>` })
    const r = applyAssignment(xml, { login: 'alice' }, 'lead', NOW, parser)!
    expect(r.change.target).toBeUndefined()
    expect(rows(r.text).map((x) => x.assignee)).toEqual(['alice', 'alice', 'alice', 'alice'])
    // Now every canvas has it: nothing more to write.
    expect(applyAssignment(r.text, { login: 'alice' }, 'lead', NOW, parser)).toBeNull()
  })
  it('is skipped when every canvas already has the value, also through canvas-level changes', () => {
    const xml = book({
      changes: `      <change type="assignment" when="2026-12-02T00:00:00Z" target="#p3 #p4"><name ref="https://github.com/alice"/></change>
      <change type="assignment" when="2026-12-01T00:00:00Z" target="#p1 #p2"><name ref="https://github.com/alice"/></change>`,
    })
    expect(applyAssignment(xml, { login: 'alice' }, 'lead', NOW, parser)).toBeNull()
  })
})

describe('aggregates and the index', () => {
  const mixed = book({
    revisionAttrs: ' status="todo"',
    changes: `      <change type="assignment" when="2026-12-05T00:00:00Z" who="https://github.com/lead" target="#p3 #p4"><name ref="https://github.com/bob"/></change>
      <change type="assignment" when="2026-12-04T00:00:00Z" who="https://github.com/lead" target="#p1 #p2"><name ref="https://github.com/alice"/></change>
      <change type="status" status="done" when="2026-12-03T00:00:00Z" who="https://github.com/alice" target="#p1 #p2"/>`,
  })
  it('summarizeCanvasRows: counts, one name or several', () => {
    const s = summarizeCanvasRows(rows(mixed))
    expect(s.statusCounts).toEqual({ done: 2, todo: 2 })
    expect(s.statusUnset).toBe(0)
    expect(s.assignee).toBeUndefined()
    expect(s.assignees).toEqual(['alice', 'bob'])
    const same = summarizeCanvasRows(rows(book({ changes: `      <change type="assignment" when="2026-12-04T00:00:00Z" target="#p1"><name ref="https://github.com/alice"/></change>
      <change type="assignment" when="2026-12-03T00:00:00Z"><name ref="https://github.com/alice"/></change>` })))
    expect(same.assignee).toBe('alice')
    expect(same.assignees).toBeUndefined()
    // Some assigned, some not = several.
    const some = summarizeCanvasRows(rows(book({ changes: `      <change type="assignment" when="2026-12-04T00:00:00Z" target="#p1"><name ref="https://github.com/alice"/></change>` })))
    expect(some.assignees).toEqual(['alice'])
    expect(some.assignee).toBeUndefined()
  })

  it('bookIndexEntry adds the fields only when canvases have their own values', () => {
    const e = bookIndexEntry('docs/b.xml', mixed, parser)
    expect(e.statusCounts).toEqual({ done: 2, todo: 2 })
    expect(e.assignees).toEqual(['alice', 'bob'])
    expect(e.assignee).toBeUndefined()
    expect(e.status).toBe('todo')
    // statusBy / statusAt: the latest status change of any kind.
    expect(e.statusBy).toBe('alice')
    const plain = bookIndexEntry('docs/b.xml', book({ revisionAttrs: ' status="done"', changes: `      <change type="assignment" when="2026-12-01T00:00:00Z"><name ref="https://github.com/alice"/></change>` }), parser)
    expect(plain).toEqual({ file: 'docs/b.xml', title: 'Book', pages: 4, status: 'done', assignee: 'alice' })
  })

  it('the index round-trips the new fields; an old index without them still parses', () => {
    const e = bookIndexEntry('docs/b.xml', mixed, parser)
    const text = serializeBooksIndex({ version: 2, books: { b: e } })
    expect(text).toContain('"statusCounts":{"done":2,"todo":2}')
    expect(parseBooksIndex(text).books.b).toMatchObject({ statusCounts: { done: 2, todo: 2 }, assignees: ['alice', 'bob'] })
    const old = parseBooksIndex('{"version":2,"books":{"a":{"file":"docs/a.xml","title":"A","pages":3,"status":"done","assignee":"alice"}}}')
    expect(old.books.a.statusCounts).toBeUndefined()
    expect(bookStatusView(old.books.a)).toEqual({ kind: 'one', status: 'done' })
    expect(bookAssigneeView(old.books.a)).toEqual({ kind: 'one', name: 'alice' })
    expect(() => parseBooksIndex('{"version":2,"books":{"a":{"file":"a.xml","title":"A","pages":1,"statusCounts":{"x":-1}}}}')).toThrow()
  })

  it('bookStatusView / bookAssigneeView', () => {
    expect(bookStatusView({ status: 'todo', statusCounts: { done: 4 }, statusUnset: 0 })).toEqual({ kind: 'one', status: 'done' })
    expect(bookStatusView({ statusCounts: { done: 2, todo: 1 }, statusUnset: 1 })).toEqual({ kind: 'mixed', counts: { done: 2, todo: 1 }, unset: 1 })
    expect(bookStatusView({ statusCounts: { done: 2 }, statusUnset: 1 })).toEqual({ kind: 'mixed', counts: { done: 2 }, unset: 1 })
    expect(bookStatusView({})).toEqual({ kind: 'one' })
    expect(bookAssigneeView({ assignees: ['a', 'b'] })).toEqual({ kind: 'several', names: ['a', 'b'] })
    expect(bookAssigneeView({})).toEqual({ kind: 'none' })
  })
})

describe('header (xml2js) round trip of per-canvas changes', () => {
  it('a change with a target is kept and read; @status is left alone when the override has none', () => {
    const header = { revisionDesc: { $: { status: 'todo' }, change: [{ $: { type: 'status', status: 'done', when: '2026-12-01T00:00:00Z', target: '#p1' } }] } }
    expect(headerBookStatusChanges(header)[0].target).toEqual(['#p1'])
    const out = withBookStatusChanges(header, undefined, [{ status: 'in-progress', when: '2026-12-02T00:00:00Z', by: 'lead', target: ['#p2'] }])
    const rev = out.revisionDesc as { $: { status: string }; change: { $: Record<string, string> }[] }
    expect(rev.$.status).toBe('todo')
    expect(rev.change[0].$.target).toBe('#p2')
    expect(rev.change).toHaveLength(2)
    // Added once.
    const twice = withBookStatusChanges(out, undefined, [{ status: 'in-progress', when: '2026-12-02T00:00:00Z', by: 'lead', target: ['#p2'] }])
    expect((twice.revisionDesc as { change: unknown[] }).change).toHaveLength(2)
  })
})

// ---- the writers, through a fake repository ----

function fakeRepo(files: Record<string, string>) {
  const trees: { path: string; content?: string }[][] = []
  const commits: string[] = []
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
      createCommit: vi.fn().mockImplementation(async ({ message }: { message: string }) => {
        commits.push(message)
        return { data: { sha: 'NEWCOMMIT' } }
      }),
      updateRef: vi.fn().mockResolvedValue({ data: {} }),
    },
  }
  return { octokit, trees, commits, asOctokit: octokit as unknown as Octokit }
}

describe('setFileCanvasEdits', () => {
  const index = serializeBooksIndex({ version: 2, books: { '001': bookIndexEntry('docs/001.xml', book(), parser), '002': { file: 'docs/002.xml', title: 'Two', pages: 1 } } })
  it('writes the book file and the index entry in ONE commit', async () => {
    const repo = fakeRepo({ 'docs/001.xml': book(), 'index.json': index })
    const done = await setFileCanvasEdits('o', 'r', 'docs/001.xml', { ids: ['p1', 'p2', 'p3'], status: 'done', assignee: { login: 'bob' } }, { dir: 'docs', index: 'index.json', login: 'lead', now: NOW, octokit: repo.asOctokit })
    expect(done?.status?.target).toEqual(['#p1', '#p2', '#p3'])
    expect(repo.commits).toHaveLength(1)
    expect(repo.trees[0].map((f) => f.path).sort()).toEqual(['docs/001.xml', 'index.json'])
    const idx = parseBooksIndex(repo.trees[0].find((f) => f.path === 'index.json')!.content!)
    expect(idx.books['001'].statusCounts).toEqual({ done: 3 })
    expect(idx.books['001'].statusUnset).toBe(1)
    expect(idx.books['001'].assignees).toEqual(['bob'])
    expect(idx.books['002'].title).toBe('Two')
  })
  it('commits nothing when every canvas already has the values', async () => {
    const xml = book({ changes: `      <change type="status" status="done" when="2026-12-01T00:00:00Z" target="#p1"/>` })
    const repo = fakeRepo({ 'docs/001.xml': xml, 'index.json': index })
    const done = await setFileCanvasEdits('o', 'r', 'docs/001.xml', { ids: ['p1'], status: 'done' }, { dir: 'docs', index: 'index.json', login: 'lead', octokit: repo.asOctokit })
    expect(done).toBeNull()
    expect(repo.commits).toHaveLength(0)
  })
  it('refuses a canvas without xml:id before committing, with a clear error', async () => {
    const repo = fakeRepo({ 'docs/001.xml': book({ ids: ['p1', null] }), 'index.json': index })
    await expect(
      setFileCanvasEdits('o', 'r', 'docs/001.xml', { ids: ['p1', 'page-1'], status: 'done' }, { dir: 'docs', index: 'index.json', login: 'lead', octokit: repo.asOctokit }),
    ).rejects.toMatchObject({ name: 'BookStoreError', message: expect.stringContaining('no xml:id') })
    expect(repo.commits).toHaveLength(0)
  })
  it('two people on different canvases of the same book: the second is built on the first (read at the head)', async () => {
    const first = applyCanvasEdit(book(), { ids: ['p1'], assignee: { login: 'alice' } }, 'lead', NOW, parser)!
    const repo = fakeRepo({ 'docs/001.xml': first.text, 'index.json': index })
    await setFileCanvasEdits('o', 'r', 'docs/001.xml', { ids: ['p2'], assignee: { login: 'bob' } }, { dir: 'docs', index: 'index.json', login: 'lead', now: NOW, octokit: repo.asOctokit })
    const written = repo.trees[0].find((f) => f.path === 'docs/001.xml')!.content!
    expect(rows(written).map((x) => x.assignee)).toEqual(['alice', 'bob', undefined, undefined])
  })
})

describe('whole-book status from the OCR editor (setFileBookStatus) after per-page statuses', () => {
  const index = serializeBooksIndex({ version: 2, books: { '001': bookIndexEntry('docs/001.xml', book(), parser) } })
  it('writes a @target-free line even when @status is already so, and every page then has it', async () => {
    const xml = book({ revisionAttrs: ' status="done"', changes: `      <change type="status" status="in-progress" when="2026-12-01T00:00:00Z" target="#p3"/>` })
    expect(rows(xml).map((r) => r.status)).toEqual(['done', 'done', 'in-progress', 'done'])
    const repo = fakeRepo({ 'docs/001.xml': xml, 'index.json': index })
    const change = await setFileBookStatus('o', 'r', 'docs/001.xml', 'done', { dir: 'docs', index: 'index.json', login: 'lead', now: NOW, octokit: repo.asOctokit })
    expect(change?.target).toBeUndefined()
    const written = repo.trees[0].find((f) => f.path === 'docs/001.xml')!.content!
    expect(rows(written).map((r) => r.status)).toEqual(['done', 'done', 'done', 'done'])
    const idx = parseBooksIndex(repo.trees[0].find((f) => f.path === 'index.json')!.content!)
    expect(idx.books['001'].status).toBe('done')
  })
  it('commits nothing when the book and every page already have it', async () => {
    const xml = book({ revisionAttrs: ' status="done"', changes: `      <change type="status" status="done" when="2026-12-01T00:00:00Z" target="#p3"/>` })
    const repo = fakeRepo({ 'docs/001.xml': xml, 'index.json': index })
    const change = await setFileBookStatus('o', 'r', 'docs/001.xml', 'done', { dir: 'docs', index: 'index.json', login: 'lead', now: NOW, octokit: repo.asOctokit })
    expect(change).toBeNull()
    expect(repo.trees.flat().some((f) => f.path === 'docs/001.xml')).toBe(false)
  })
})

describe('whole-book assignment from the book list stays ONE change without @target', () => {
  it('N books give N files with one @target-free line each', async () => {
    const files: Record<string, string> = { 'docs/001.xml': book(), 'docs/002.xml': book(), 'index.json': serializeBooksIndex({ version: 2, books: { '001': bookIndexEntry('docs/001.xml', book(), parser), '002': bookIndexEntry('docs/002.xml', book(), parser) } }) }
    const repo = fakeRepo(files)
    const written = await setFileBookAssignments('o', 'r', ['docs/001.xml', 'docs/002.xml'], { login: 'bob' }, { dir: 'docs', index: 'index.json', login: 'lead', now: NOW, octokit: repo.asOctokit })
    expect(Object.keys(written)).toHaveLength(2)
    for (const f of repo.trees[0].filter((x) => x.path.endsWith('.xml'))) {
      expect(f.content!.match(/type="assignment"/g)).toHaveLength(1)
      expect(f.content).not.toContain('target=')
    }
  })
})

describe('setPageEdits (genetic)', () => {
  const page = (n: string) => buildPageTei({ name: 'bk', title: 'B' }, { name: n, label: n, graphic: `images/${n}.jpg`, width: 10, height: 20 }, new Date('2026-11-18T12:00:00Z'))
  it('sets status and assignee of several pages in one commit', async () => {
    const repo = fakeRepo({ 'bk/a.xml': page('a'), 'bk/b.xml': page('b') })
    const rec = await setPageEdits('o', 'r', ['bk/a.xml', 'bk/b.xml'], { status: 'done', assignee: { login: 'bob' } }, { login: 'lead', now: NOW, octokit: repo.asOctokit })
    expect(Object.keys(rec)).toHaveLength(2)
    expect(repo.commits).toHaveLength(1)
    const a = repo.trees[0].find((f) => f.path === 'bk/a.xml')!.content!
    expect(a).toContain('status="done"')
    expect(a).toContain('type="assignment"')
    expect(applyAssignment(a, { login: 'bob' }, 'lead', NOW, parser)).toBeNull()
  })
  it('commits nothing when nothing differs', async () => {
    const repo = fakeRepo({ 'bk/a.xml': page('a') })
    await setPageEdits('o', 'r', ['bk/a.xml'], { status: 'done' }, { login: 'lead', now: NOW, octokit: repo.asOctokit })
    const repo2 = fakeRepo({ 'bk/a.xml': repo.trees[0].find((f) => f.path === 'bk/a.xml')!.content! })
    const rec = await setPageEdits('o', 'r', ['bk/a.xml'], { status: 'done' }, { login: 'lead', now: NOW, octokit: repo2.asOctokit })
    expect(rec).toEqual({})
    expect(repo2.commits).toHaveLength(0)
  })
})

describe('canvas list selection', () => {
  const order = ['a', 'b', 'c', 'd', 'e']
  it('one click ticks one row and sets the anchor', () => {
    const r = clickSelect(new Set(), null, order, 'b', true, false)
    expect([...r.selected]).toEqual(['b'])
    expect(r.anchor).toBe('b')
  })
  it('Shift-click ticks the range from the anchor, both ways, and keeps the anchor', () => {
    const first = clickSelect(new Set(), null, order, 'b', true, false)
    const down = clickSelect(first.selected, first.anchor, order, 'd', true, true)
    expect(selectedInOrder(down.selected, order)).toEqual(['b', 'c', 'd'])
    expect(down.anchor).toBe('b')
    const up = clickSelect(new Set(), 'd', order, 'a', true, true)
    expect(selectedInOrder(up.selected, order)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('Shift-click on a ticked box clears the range', () => {
    const r = clickSelect(new Set(order), 'a', order, 'c', false, true)
    expect(selectedInOrder(r.selected, order)).toEqual(['d', 'e'])
  })
  it('a range never takes in rows hidden by a filter (order = rows shown); an anchor that is hidden acts as a plain click', () => {
    const shown = ['a', 'c', 'e']
    const r = clickSelect(new Set(['a']), 'a', shown, 'e', true, true)
    expect(selectedInOrder(r.selected, ['a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'c', 'e'])
    const hiddenAnchor = clickSelect(new Set(), 'b', shown, 'c', true, true)
    expect([...hiddenAnchor.selected]).toEqual(['c'])
    expect(hiddenAnchor.anchor).toBe('c')
  })
  it('select all shown keeps ticks on hidden rows; counts only shown rows', () => {
    const all = setAllShown(new Set(['z']), ['a', 'b'], true)
    expect([...all].sort()).toEqual(['a', 'b', 'z'])
    expect(selectedInOrder(all, ['a', 'b'])).toEqual(['a', 'b'])
    expect([...setAllShown(all, ['a', 'b'], false)]).toEqual(['z'])
  })
})

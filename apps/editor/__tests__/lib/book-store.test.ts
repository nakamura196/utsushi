import type { Octokit } from '@octokit/rest'
import { utf8ToBase64 } from '@/lib/base64'
import { commitFiles, CommitConflictError } from '@/lib/github-commit'
import { addPages, BookStoreError, createBook, getBook, listBooks, savePage, setFileBookAssignments, setFileBookStatus, setFileBookStatuses } from '@/lib/book-store'
import { parseBooksIndex, serializeBooksIndex, type BooksIndex } from '@/lib/ocr-books'
import { openGePage, serializeGePage, type GePage } from '@/lib/ge-profile'
import { parseBook } from '@/lib/books'

vi.mock('@/lib/github-fetch', () => ({ fetchGitHubAPI: vi.fn() }))

/** A fake repository: files at the head commit, and the git calls commitFiles makes. */
function fakeRepo(files: Record<string, string>, { refs = ['HEAD'], updateRefErrors = [] as number[] } = {}) {
  const refQueue = [...refs]
  const errors = [...updateRefErrors]
  const trees: unknown[][] = []
  const octokit = {
    repos: {
      get: vi.fn().mockResolvedValue({ data: { default_branch: 'main' } }),
      getContent: vi.fn().mockImplementation(async ({ path }: { path: string }) => {
        if (path in files) return { data: { type: 'file', content: utf8ToBase64(files[path]) } }
        if (Object.keys(files).some((f) => f.startsWith(`${path}/`))) return { data: [] }
        throw Object.assign(new Error('Not Found'), { status: 404 })
      }),
    },
    git: {
      getRef: vi.fn().mockImplementation(async () => ({ data: { object: { sha: refQueue.length > 1 ? refQueue.shift() : refQueue[0] } } })),
      getCommit: vi.fn().mockResolvedValue({ data: { tree: { sha: 'BASETREE' } } }),
      createBlob: vi.fn().mockResolvedValue({ data: { sha: 'BLOB' } }),
      createTree: vi.fn().mockImplementation(async ({ tree }: { tree: unknown[] }) => {
        trees.push(tree)
        return { data: { sha: 'NEWTREE' } }
      }),
      createCommit: vi.fn().mockResolvedValue({ data: { sha: 'NEWCOMMIT' } }),
      updateRef: vi.fn().mockImplementation(async () => {
        const status = errors.shift()
        if (status) throw Object.assign(new Error('Update is not a fast forward'), { status })
        return { data: {} }
      }),
    },
  }
  return { octokit, trees, asOctokit: octokit as unknown as Octokit }
}

type TreeEntry = { path: string; content?: string; sha?: string }
const contentOf = (tree: unknown[], path: string) => (tree as TreeEntry[]).find((e) => e.path === path)

describe('commitFiles', () => {
  it('makes one commit on the head and moves the branch without force', async () => {
    const { octokit, asOctokit } = fakeRepo({})
    const result = await commitFiles(asOctokit, {
      owner: 'o',
      repo: 'r',
      message: 'm',
      prepare: async () => [
        { path: 'a.txt', content: 'A' },
        { path: 'b.jpg', content: 'AAAA', encoding: 'base64' },
      ],
    })
    expect(result.commitSha).toBe('NEWCOMMIT')
    expect(octokit.git.createBlob).toHaveBeenCalledWith(expect.objectContaining({ content: 'AAAA', encoding: 'base64' }))
    expect(octokit.git.createTree).toHaveBeenCalledWith(
      expect.objectContaining({
        base_tree: 'BASETREE',
        tree: [
          expect.objectContaining({ path: 'a.txt', content: 'A' }),
          expect.objectContaining({ path: 'b.jpg', sha: 'BLOB' }),
        ],
      }),
    )
    expect(octokit.git.createCommit).toHaveBeenCalledWith(expect.objectContaining({ parents: ['HEAD'] }))
    expect(octokit.git.updateRef).toHaveBeenCalledWith(expect.objectContaining({ ref: 'heads/main', sha: 'NEWCOMMIT', force: false }))
  })

  it('prepares again from the new head when someone committed in between', async () => {
    const { octokit, asOctokit } = fakeRepo({}, { refs: ['H1', 'H2'], updateRefErrors: [422] })
    const heads: string[] = []
    await commitFiles(asOctokit, {
      owner: 'o',
      repo: 'r',
      message: 'm',
      prepare: async (head) => {
        heads.push(head.headSha)
        return [{ path: 'a', content: 'x' }]
      },
    })
    expect(heads).toEqual(['H1', 'H2'])
    expect(octokit.git.createCommit).toHaveBeenLastCalledWith(expect.objectContaining({ parents: ['H2'] }))
  })

  it('gives up after the attempts, and passes other errors through', async () => {
    const busy = fakeRepo({}, { updateRefErrors: [422, 422, 422] })
    await expect(
      commitFiles(busy.asOctokit, { owner: 'o', repo: 'r', message: 'm', prepare: async () => [{ path: 'a', content: 'x' }] }),
    ).rejects.toBeInstanceOf(CommitConflictError)

    const denied = fakeRepo({}, { updateRefErrors: [403] })
    await expect(
      commitFiles(denied.asOctokit, { owner: 'o', repo: 'r', message: 'm', prepare: async () => [{ path: 'a', content: 'x' }] }),
    ).rejects.toMatchObject({ status: 403 })
  })

  it('commits to the specified branch without touching the default branch', async () => {
    const { octokit, asOctokit } = fakeRepo({})
    await commitFiles(asOctokit, {
      owner: 'o',
      repo: 'r',
      branch: 'feat/trial',
      message: 'm',
      prepare: async () => [{ path: 'a.txt', content: 'A' }],
    })
    expect(octokit.repos.get).not.toHaveBeenCalled()
    expect(octokit.git.getRef).toHaveBeenCalledWith(expect.objectContaining({ ref: 'heads/feat/trial' }))
    expect(octokit.git.updateRef).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'heads/feat/trial', sha: 'NEWCOMMIT', force: false }),
    )
  })
})

const BOOK = JSON.stringify({ title: 'Ms. fr. 225', shelfmark: 'Ms. fr. 225', custom: true, pages: ['f-1r'] })

describe('createBook', () => {
  it('writes book.json with no pages', async () => {
    const { trees, asOctokit } = fakeRepo({})
    await createBook('o', 'r', 'ms-fr-225', { title: 'Ms. fr. 225', holder: 'BGE' }, asOctokit)
    const entry = contentOf(trees[0], 'ms-fr-225/book.json')
    expect(parseBook(entry!.content!).meta).toEqual({ title: 'Ms. fr. 225', holder: 'BGE', pages: [] })
  })

  it('refuses a folder that already exists, or a bad name', async () => {
    const { octokit, asOctokit } = fakeRepo({ 'ms-fr-225/x.xml': '<TEI/>' })
    await expect(createBook('o', 'r', 'ms-fr-225', { title: 'T' }, asOctokit)).rejects.toMatchObject({ code: 'exists' })
    await expect(createBook('o', 'r', 'Bad Name', { title: 'T' }, asOctokit)).rejects.toMatchObject({ code: 'invalid-name' })
    expect(octokit.git.createCommit).not.toHaveBeenCalled()
  })

  it('turns a 401 into "sign in again"', async () => {
    const { octokit, asOctokit } = fakeRepo({})
    octokit.repos.get.mockRejectedValue(Object.assign(new Error('Bad credentials'), { status: 401 }))
    await expect(createBook('o', 'r', 'b', { title: 'T' }, asOctokit)).rejects.toMatchObject({ code: 'unauthorized' })
  })
})

describe('addPages', () => {
  const page = (name: string) => ({ name, label: name, graphic: `https://i/${name}/full/full/0/default.jpg`, width: 10, height: 20 })

  it('writes the pages, an uploaded image and the new page order in one commit', async () => {
    const { octokit, trees, asOctokit } = fakeRepo({ 'ms-fr-225/book.json': BOOK, 'ms-fr-225/f-1r.xml': '<TEI/>' })
    await addPages(
      'o',
      'r',
      'ms-fr-225',
      [{ page: page('f-1v') }, { page: { ...page('f-2r'), graphic: 'images/f-2r.jpg' }, imageBase64: 'QUJD' }],
      { octokit: asOctokit, now: new Date('2026-11-18T00:00:00Z') },
    )
    expect(octokit.git.createCommit).toHaveBeenCalledTimes(1)
    const tree = trees[0] as TreeEntry[]
    expect(tree.map((e) => e.path)).toEqual(['ms-fr-225/f-1v.xml', 'ms-fr-225/images/f-2r.jpg', 'ms-fr-225/f-2r.xml', 'ms-fr-225/book.json'])
    expect(contentOf(tree, 'ms-fr-225/images/f-2r.jpg')!.sha).toBe('BLOB')
    expect(contentOf(tree, 'ms-fr-225/f-1v.xml')!.content).toContain('<title>Ms. fr. 225, f-1v</title>')
    const { meta, extra } = parseBook(contentOf(tree, 'ms-fr-225/book.json')!.content!)
    expect(meta.pages).toEqual(['f-1r', 'f-1v', 'f-2r'])
    expect(extra).toEqual({ custom: true })
    expect(octokit.git.createCommit).toHaveBeenCalledWith(expect.objectContaining({ message: 'Add 2 pages to ms-fr-225 (f-1v … f-2r)' }))
  })

  it('refuses a page that exists, even when book.json does not list it', async () => {
    const { octokit, asOctokit } = fakeRepo({ 'b/book.json': '{"title":"B","pages":[]}', 'b/p1.xml': '<TEI/>' })
    await expect(addPages('o', 'r', 'b', [{ page: page('p1') }], { octokit: asOctokit })).rejects.toMatchObject({ code: 'exists' })
    expect(octokit.git.createCommit).not.toHaveBeenCalled()
  })

  it('refuses duplicate names in one batch and a missing book', async () => {
    const { asOctokit } = fakeRepo({})
    await expect(addPages('o', 'r', 'b', [{ page: page('a') }, { page: page('a') }], { octokit: asOctokit })).rejects.toBeInstanceOf(
      BookStoreError,
    )
    await expect(addPages('o', 'r', 'b', [{ page: page('a') }], { octokit: asOctokit })).rejects.toMatchObject({ code: 'not-found' })
  })
})

/** fetchGitHubAPI-shaped fake over a set of files. */
function fakeFetcher(files: Record<string, string>) {
  return async (input: string) => {
    const path = new URL(input, 'http://x').searchParams.get('path') ?? ''
    // Not `new Response`: vitest.setup.js replaces it with a stub that has no `ok`.
    const body = (data: unknown, status = 200) =>
      ({ status, ok: status < 300, json: async () => data }) as unknown as Response
    if (path in files) return body({ type: 'file', content: { content: utf8ToBase64(files[path]) } })
    const prefix = path ? `${path}/` : ''
    const children = new Map<string, string>()
    for (const f of Object.keys(files)) {
      if (!f.startsWith(prefix)) continue
      const rest = f.slice(prefix.length)
      const name = rest.split('/')[0]
      children.set(name, rest.includes('/') ? 'dir' : 'file')
    }
    if (children.size === 0) return body({ error: 'Not Found' }, 404)
    return body({ type: 'directory', files: [...children].map(([name, type]) => ({ name, path: prefix + name, type })) })
  }
}

describe('savePage', () => {
  const PAGE: GePage = {
    title: 'T',
    authority: 'A',
    idno: 'p',
    sourceDesc: 'S',
    created: '2026-11-01T00:00:00Z',
    graphic: 'https://i/p/full/full/0/default.jpg',
    width: 10,
    height: 20,
    layers: [
      {
        id: 'L_a',
        name: 'a',
        unlisted: false,
        signs: [{ id: 'z1', shape: { kind: 'rect', ulx: 0, uly: 0, lrx: 1, lry: 1 }, text: 'x', tags: [], notes: [] }],
      },
    ],
  }
  const ORIGINAL = serializeGePage(PAGE)
  const edited: GePage = { ...PAGE, layers: [{ ...PAGE.layers[0], signs: [{ ...PAGE.layers[0].signs[0], text: 'y' }] }] }

  it('records who saved the page on the modified change, and nobody without a login', async () => {
    const now = new Date('2026-12-03T05:12:34.567Z')
    const repo = fakeRepo({ 'b/p.xml': ORIGINAL })
    const saved = await savePage('o', 'r', 'b/p.xml', { expected: ORIGINAL, page: edited, octokit: repo.asOctokit, now, login: 'editor1' })
    expect(saved.page.updatedBy).toBe('editor1')
    expect(contentOf(repo.trees[0], 'b/p.xml')!.content).toContain('<change type="modified" when="2026-12-03T05:12:34Z" who="https://github.com/editor1"/>')

    // Saved again without a login: the earlier saver is not carried over.
    const anon = fakeRepo({ 'b/p.xml': saved.text })
    const again = await savePage('o', 'r', 'b/p.xml', { expected: saved.text, page: saved.page, octokit: anon.asOctokit, now })
    expect(again.page.updatedBy).toBeUndefined()
    expect(contentOf(anon.trees[0], 'b/p.xml')!.content).toContain('<change type="modified" when="2026-12-03T05:12:34Z"/>')
  })

  it('records who changed the status and when, only when the status changes (docs/plans/status-by.md)', async () => {
    const now = new Date('2026-12-03T05:12:34.567Z')
    const repo = fakeRepo({ 'b/p.xml': ORIGINAL })
    const changed = await savePage('o', 'r', 'b/p.xml', { expected: ORIGINAL, page: { ...PAGE, status: 'done' }, octokit: repo.asOctokit, now, login: 'editor1' })
    expect(changed.page.statusChanges).toEqual([{ status: 'done', when: '2026-12-03T05:12:34Z', by: 'editor1' }])
    expect(contentOf(repo.trees[0], 'b/p.xml')!.content).toContain(
      '<change type="status" status="done" when="2026-12-03T05:12:34Z" who="https://github.com/editor1"/>',
    )

    // Saved again by someone else with only a text edit: the record stays as it was.
    const next = fakeRepo({ 'b/p.xml': changed.text })
    const text = await savePage('o', 'r', 'b/p.xml', {
      expected: changed.text,
      page: { ...changed.page, layers: edited.layers },
      octokit: next.asOctokit,
      now: new Date('2026-12-04T00:00:00Z'),
      login: 'nakamura196',
    })
    expect(text.page.statusChanges).toEqual(changed.page.statusChanges)

    // A second status change adds a line; the first stays.
    const third = await savePage('o', 'r', 'b/p.xml', {
      expected: changed.text,
      page: { ...changed.page, status: 'in-progress' },
      octokit: next.asOctokit,
      now: new Date('2026-12-05T00:00:00Z'),
      login: 'lead',
    })
    expect(third.page.statusChanges?.map((c) => [c.status, c.by])).toEqual([
      ['in-progress', 'lead'],
      ['done', 'editor1'],
    ])
    expect(contentOf(next.trees.at(-1)!, 'b/p.xml')!.content!.match(/type="status"/g)).toHaveLength(2)

    // No login (not signed in as far as the page knows): nothing is recorded.
    const anon = fakeRepo({ 'b/p.xml': ORIGINAL })
    const plain = await savePage('o', 'r', 'b/p.xml', { expected: ORIGINAL, page: { ...PAGE, status: 'done' }, octokit: anon.asOctokit, now })
    expect(plain.page.statusChanges).toBeUndefined()
  })

  it('writes the page with the time of the change, in one commit', async () => {
    const { octokit, trees, asOctokit } = fakeRepo({ 'b/p.xml': ORIGINAL })
    const result = await savePage('o', 'r', 'b/p.xml', {
      expected: ORIGINAL,
      page: edited,
      octokit: asOctokit,
      now: new Date('2026-11-18T01:02:03.456Z'),
    })
    const written = contentOf(trees[0], 'b/p.xml')!.content!
    expect(written).toBe(result.text)
    expect(written).toContain('<seg>y</seg>')
    expect(written).toContain('<change type="created" when="2026-11-01T00:00:00Z"/>')
    expect(written).toContain('<change type="modified" when="2026-11-18T01:02:03Z"/>')
    expect(openGePage(written)).toMatchObject({ ok: true, editable: true })
    expect(result.page.updated).toBe('2026-11-18T01:02:03Z')
    expect(octokit.git.createCommit).toHaveBeenCalledWith(expect.objectContaining({ message: 'Edit b/p.xml' }))
  })

  it('stops when the file changed on GitHub or is gone, and writes nothing', async () => {
    const cases: Record<string, string>[] = [{ 'b/p.xml': ORIGINAL.replace('<seg>x</seg>', '<seg>z</seg>') }, {}]
    for (const files of cases) {
      const { octokit, asOctokit } = fakeRepo(files)
      await expect(savePage('o', 'r', 'b/p.xml', { expected: ORIGINAL, page: edited, octokit: asOctokit })).rejects.toMatchObject({
        code: 'changed',
      })
      expect(octokit.git.createCommit).not.toHaveBeenCalled()
    }
  })

  it('turns a 401 into "sign in again"', async () => {
    const { octokit, asOctokit } = fakeRepo({ 'b/p.xml': ORIGINAL })
    octokit.repos.get.mockRejectedValueOnce(Object.assign(new Error('Bad credentials'), { status: 401 }))
    await expect(savePage('o', 'r', 'b/p.xml', { expected: ORIGINAL, page: edited, octokit: asOctokit })).rejects.toMatchObject({
      code: 'unauthorized',
    })
  })
})

describe('reading books', () => {
  const files = {
    '.tei-editor.json': '{"mode":"genetic"}',
    'README.md': '#',
    'b-second/book.json': '{"title":"B","pages":["p1","gone"]}',
    'b-second/p1.xml': '<TEI/>',
    'b-second/stray.xml': '<TEI/>',
    'b-second/images/p1.jpg': 'x',
    'a-first/book.json': '{"title":"A","pages":[]}',
    'broken/book.json': '{',
    'not-a-book/notes.txt': 'x',
  }

  it('lists folders with a book.json, sorted by title; broken ones separately', async () => {
    const listing = await listBooks('o', 'r', fakeFetcher(files))
    expect(listing.books.map((b) => b.name)).toEqual(['a-first', 'b-second'])
    expect(listing.broken).toEqual([{ name: 'broken', error: 'book.json is not valid JSON' }])
  })

  it('shows listed pages in order, flags missing files and lists stray TEI files', async () => {
    const book = await getBook('o', 'r', 'b-second', fakeFetcher(files))
    expect(book.pages).toEqual([
      { name: 'p1', path: 'b-second/p1.xml', missing: false },
      { name: 'gone', path: 'b-second/gone.xml', missing: true },
    ])
    expect(book.unlisted).toEqual([{ name: 'stray', path: 'b-second/stray.xml' }])
  })

  it('says when the book does not exist', async () => {
    await expect(getBook('o', 'r', 'nope', fakeFetcher(files))).rejects.toMatchObject({ code: 'not-found' })
  })
})

describe('setFileBookStatus (file-per-book, Stage 2)', () => {
  const tei = (rev: string) => `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc><titleStmt><title>大般若</title></titleStmt>
      <publicationStmt><idno type="URI">https://example.org/001-01/manifest</idno></publicationStmt></fileDesc>
    ${rev}<listChange><change>x</change></listChange></revisionDesc>
  </teiHeader>
  <text><body><p><pb n="1"/>a<pb n="2"/>b</p></body></text>
</TEI>`
  const index: BooksIndex = {
    version: 2,
    books: {
      '001-01': { file: 'docs/001-01.xml', title: '大般若', manifest: 'https://example.org/001-01/manifest', pages: 2, updated: '2026-01-01T00:00:00Z' },
      '001-02': { file: 'docs/001-02.xml', title: '別の本', pages: 5, status: 'done' },
    },
  }
  const opts = (octokit: Octokit) => ({ dir: 'docs', index: 'books-index.json', octokit, branch: 'books-list', now: new Date('2026-12-03T01:02:03.456Z'), login: 'editor1' })

  it('writes the start tag and the one index entry in one commit on the branch', async () => {
    const { octokit, trees, asOctokit } = fakeRepo({ 'docs/001-01.xml': tei('<revisionDesc>'), 'books-index.json': serializeBooksIndex(index) })
    await setFileBookStatus('o', 'r', 'docs/001-01.xml', 'in-progress', opts(asOctokit))
    expect(octokit.git.createCommit).toHaveBeenCalledTimes(1)
    expect(octokit.git.createCommit).toHaveBeenCalledWith(expect.objectContaining({ message: 'Set status of docs/001-01.xml to in-progress' }))
    expect(octokit.git.getRef).toHaveBeenCalledWith(expect.objectContaining({ ref: 'heads/books-list' }))
    // Only the start tag and the status record inside listChange change (docs/plans/status-by.md).
    expect(contentOf(trees[0], 'docs/001-01.xml')?.content).toBe(
      tei('<revisionDesc status="in-progress">').replace(
        '<listChange>',
        '<listChange><change type="status" status="in-progress" when="2026-12-03T01:02:03Z" who="https://github.com/editor1"/>',
      ),
    )
    const written = parseBooksIndex(contentOf(trees[0], 'books-index.json')!.content!)
    expect(written.books['001-01']).toEqual({
      ...index.books['001-01'],
      status: 'in-progress',
      updated: '2026-12-03T01:02:03Z',
      statusBy: 'editor1',
      statusAt: '2026-12-03T01:02:03Z',
      stages: { 'in-progress': { by: 'editor1', at: '2026-12-03T01:02:03Z' } },
    })
    expect(written.books['001-02']).toEqual(index.books['001-02'])
  })

  it('two successive changes leave two lines, and the index keeps the latest change per status', async () => {
    const first = fakeRepo({ 'docs/001-01.xml': tei('<revisionDesc>'), 'books-index.json': serializeBooksIndex(index) })
    await setFileBookStatus('o', 'r', 'docs/001-01.xml', 'done', { ...opts(first.asOctokit), login: 'alice', now: new Date('2026-12-03T01:00:00Z') })
    const afterFirst = {
      'docs/001-01.xml': contentOf(first.trees[0], 'docs/001-01.xml')!.content!,
      'books-index.json': contentOf(first.trees[0], 'books-index.json')!.content!,
    }
    const second = fakeRepo(afterFirst)
    await setFileBookStatus('o', 'r', 'docs/001-01.xml', 'checked', { ...opts(second.asOctokit), login: 'lead', now: new Date('2026-12-04T01:00:00Z') })
    const xml = contentOf(second.trees[0], 'docs/001-01.xml')!.content!
    expect(xml.match(/<change type="status"/g)).toHaveLength(2)
    expect(xml).toBe(
      tei('<revisionDesc status="checked">').replace(
        '<listChange>',
        '<listChange><change type="status" status="checked" when="2026-12-04T01:00:00Z" who="https://github.com/lead"/>' +
          '<change type="status" status="done" when="2026-12-03T01:00:00Z" who="https://github.com/alice"/>',
      ),
    )
    const entry = parseBooksIndex(contentOf(second.trees[0], 'books-index.json')!.content!).books['001-01']
    expect(entry.statusBy).toBe('lead')
    expect(entry.stages).toEqual({
      done: { by: 'alice', at: '2026-12-03T01:00:00Z' },
      checked: { by: 'lead', at: '2026-12-04T01:00:00Z' },
    })
  })

  it('a file already at that status only corrects a stale index entry', async () => {
    const { octokit, trees, asOctokit } = fakeRepo({ 'docs/001-01.xml': tei('<revisionDesc status="done">'), 'books-index.json': serializeBooksIndex(index) })
    await setFileBookStatus('o', 'r', 'docs/001-01.xml', 'done', opts(asOctokit))
    expect(trees[0].map((e) => (e as TreeEntry).path)).toEqual(['books-index.json'])
    expect(parseBooksIndex(contentOf(trees[0], 'books-index.json')!.content!).books['001-01'].updated).toBe('2026-01-01T00:00:00Z')

    const synced = { ...index, books: { ...index.books, '001-01': { ...index.books['001-01'], status: 'done' as const } } }
    const again = fakeRepo({ 'docs/001-01.xml': tei('<revisionDesc status="done">'), 'books-index.json': serializeBooksIndex(synced) })
    await setFileBookStatus('o', 'r', 'docs/001-01.xml', 'done', opts(again.asOctokit))
    expect(again.octokit.git.createCommit).not.toHaveBeenCalled()
    expect(octokit.git.createCommit).toHaveBeenCalledTimes(1)
  })

  it('writes nothing when the file, the index or the folder is not right', async () => {
    const cases: [Record<string, string>, string, object][] = [
      [{ 'books-index.json': serializeBooksIndex(index) }, 'docs/001-01.xml', { code: 'not-found' }],
      [{ 'docs/001-01.xml': tei('<revisionDesc>') }, 'docs/001-01.xml', { code: 'not-found', text: { key: 'notFound', values: { path: 'books-index.json' } } }],
      [{ 'docs/001-01.xml': '<TEI/>', 'books-index.json': serializeBooksIndex(index) }, 'docs/001-01.xml', { code: 'failed', text: expect.objectContaining({ key: 'statusNotSet' }) }],
      [{ 'docs/001-01.xml': tei('<revisionDesc>'), 'books-index.json': '{"version":2}' }, 'docs/001-01.xml', { code: 'failed' }],
      [{ 'docs/proofread/x.xml': tei('<revisionDesc>') }, 'docs/proofread/x.xml', { text: expect.objectContaining({ key: 'notBookFile' }) }],
    ]
    for (const [files, path, error] of cases) {
      const { octokit, asOctokit } = fakeRepo(files)
      await expect(setFileBookStatus('o', 'r', path, 'done', opts(asOctokit))).rejects.toMatchObject(error)
      expect(octokit.git.createCommit).not.toHaveBeenCalled()
    }
  })
})

describe('setFileBookAssignments (several books, one commit)', () => {
  const tei = (name: string, rev = '<revisionDesc>') => `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc><titleStmt><title>${name}</title></titleStmt></fileDesc>
    ${rev}<listChange><change>x</change></listChange></revisionDesc>
  </teiHeader>
  <text><body><p><pb n="1"/>a</p></body></text>
</TEI>`
  const index: BooksIndex = {
    version: 2,
    books: {
      '001-01': { file: 'docs/001-01.xml', title: 'A', pages: 1, status: 'done' },
      '001-02': { file: 'docs/001-02.xml', title: 'B', pages: 1 },
      '001-03': { file: 'docs/001-03.xml', title: 'C', pages: 1 },
    },
  }
  const files = () => ({
    'docs/001-01.xml': tei('A', '<revisionDesc status="done">'),
    'docs/001-02.xml': tei('B'),
    'docs/001-03.xml': tei('C'),
    'books-index.json': serializeBooksIndex(index),
  })
  const opts = (octokit: Octokit) => ({ dir: 'docs', index: 'books-index.json', octokit, branch: 'b', now: new Date('2026-12-09T00:00:00Z'), login: 'lead' })

  it('sets the status of several books in ONE commit, and leaves those whose pages differ', async () => {
    const mixed = tei('C').replace('<listChange>', '<listChange><change type="status" status="done" when="2026-12-01T00:00:00Z" who="https://github.com/x" target="#s1"/>').replace('<text>', '<facsimile><surface xml:id="s1"/><surface xml:id="s2"/></facsimile><text>')
    const { octokit, trees, asOctokit } = fakeRepo({ ...files(), 'docs/001-03.xml': mixed })
    const paths = ['docs/001-01.xml', 'docs/001-02.xml', 'docs/001-03.xml']
    const { changes, mixed: left } = await setFileBookStatuses('o', 'r', paths, 'done', opts(asOctokit))
    expect(octokit.git.createCommit).toHaveBeenCalledTimes(1)
    expect(octokit.git.createCommit).toHaveBeenCalledWith(expect.objectContaining({ message: 'Set status of 3 books to done' }))
    // 001-01 is done already, so nothing is written for it.
    expect(Object.keys(changes)).toEqual(['docs/001-02.xml'])
    expect(left).toEqual(['docs/001-03.xml'])
    expect(trees[0].map((e) => (e as TreeEntry).path).sort()).toEqual(['books-index.json', 'docs/001-02.xml'])
    expect(contentOf(trees[0], 'docs/001-02.xml')?.content).toContain('<revisionDesc status="done">')
  })

  it('changes the status of none when one of the books cannot be read or changed', async () => {
    const all: Record<string, string> = files()
    const paths = ['docs/001-02.xml', 'docs/001-03.xml']
    const without = (path: string, xml?: string) => {
      const f = { ...all }
      if (xml === undefined) delete f[path]
      else f[path] = xml
      return f
    }
    for (const broken of [without('docs/001-03.xml'), without('docs/001-03.xml', '<TEI')]) {
      const { octokit, asOctokit } = fakeRepo(broken)
      await expect(setFileBookStatuses('o', 'r', paths, 'done', opts(asOctokit))).rejects.toThrow()
      expect(octokit.git.createTree).not.toHaveBeenCalled()
      expect(octokit.git.updateRef).not.toHaveBeenCalled()
    }
  })

  it('writes every chosen book and the index in ONE commit, and nothing else', async () => {
    const { octokit, trees, asOctokit } = fakeRepo(files())
    const written = await setFileBookAssignments('o', 'r', ['docs/001-01.xml', 'docs/001-02.xml'], { login: 'corrector' }, opts(asOctokit))
    expect(octokit.git.createCommit).toHaveBeenCalledTimes(1)
    expect(octokit.git.createCommit).toHaveBeenCalledWith(expect.objectContaining({ message: 'Assign 2 books to corrector' }))
    expect(trees[0].map((e) => (e as TreeEntry).path).sort()).toEqual(['books-index.json', 'docs/001-01.xml', 'docs/001-02.xml'])
    expect(Object.keys(written).sort()).toEqual(['docs/001-01.xml', 'docs/001-02.xml'])
    const line = '<change type="assignment" when="2026-12-09T00:00:00Z" who="https://github.com/lead"><name ref="https://github.com/corrector"/></change>'
    expect(contentOf(trees[0], 'docs/001-02.xml')?.content).toBe(tei('B').replace('<listChange>', `<listChange>${line}`))
    const idx = parseBooksIndex(contentOf(trees[0], 'books-index.json')!.content!)
    expect(idx.books['001-01'].assignee).toBe('corrector')
    expect(idx.books['001-01'].status).toBe('done')
    expect(idx.books['001-02'].assignee).toBe('corrector')
    expect(idx.books['001-03']).toEqual(index.books['001-03'])
  })

  it('leaves out a book that already has that assignee, and commits nothing when none changes', async () => {
    const f = { ...files(), 'docs/001-01.xml': tei('A', '<revisionDesc status="done">').replace('<listChange>', '<listChange><change type="assignment" when="2026-12-01T00:00:00Z" who="https://github.com/lead"><name>山田</name></change>') }
    const { octokit, trees, asOctokit } = fakeRepo(f)
    const written = await setFileBookAssignments('o', 'r', ['docs/001-01.xml', 'docs/001-02.xml'], { name: '山田' }, opts(asOctokit))
    expect(Object.keys(written)).toEqual(['docs/001-02.xml'])
    expect(trees[0].map((e) => (e as TreeEntry).path).sort()).toEqual(['books-index.json', 'docs/001-02.xml'])
    const none = fakeRepo(f)
    expect(await setFileBookAssignments('o', 'r', ['docs/001-01.xml'], { name: '山田' }, opts(none.asOctokit))).toEqual({})
    expect(none.octokit.git.createCommit).not.toHaveBeenCalled()
    expect(octokit.git.createCommit).toHaveBeenCalledTimes(1)
  })

  it('clears with a change that has no name, and only when there is an assignee to clear', async () => {
    const assigned = { ...files(), 'docs/001-02.xml': tei('B').replace('<listChange>', '<listChange><change type="assignment" when="2026-12-01T00:00:00Z" who="https://github.com/lead"><name ref="https://github.com/x"/></change>') }
    const { octokit, trees, asOctokit } = fakeRepo(assigned)
    await setFileBookAssignments('o', 'r', ['docs/001-01.xml', 'docs/001-02.xml'], null, opts(asOctokit))
    expect(octokit.git.createCommit).toHaveBeenCalledWith(expect.objectContaining({ message: 'Clear the assignee of 2 books' }))
    expect(trees[0].map((e) => (e as TreeEntry).path).sort()).toEqual(['books-index.json', 'docs/001-02.xml'])
    const xml = contentOf(trees[0], 'docs/001-02.xml')!.content!
    expect(xml).toContain('<change type="assignment" when="2026-12-09T00:00:00Z" who="https://github.com/lead"/>')
    expect(parseBooksIndex(contentOf(trees[0], 'books-index.json')!.content!).books['001-02'].assignee).toBeUndefined()
  })

  it('writes nothing when any one book cannot be edited safely', async () => {
    const { octokit, asOctokit } = fakeRepo({ ...files(), 'docs/001-02.xml': '<TEI/>' })
    await expect(setFileBookAssignments('o', 'r', ['docs/001-01.xml', 'docs/001-02.xml'], { login: 'x' }, opts(asOctokit))).rejects.toMatchObject({ code: 'failed', text: expect.objectContaining({ key: 'assignmentNotSet' }) })
    expect(octokit.git.createCommit).not.toHaveBeenCalled()
    const other = fakeRepo(files())
    await expect(setFileBookAssignments('o', 'r', ['docs/sub/x.xml'], { login: 'x' }, opts(other.asOctokit))).rejects.toMatchObject({ text: expect.objectContaining({ key: 'notBookFile' }) })
  })
})

it('commitFiles reads a file over 1 MB from its blob instead of taking it as empty', async () => {
  const { octokit, asOctokit } = fakeRepo({})
  octokit.repos.getContent.mockResolvedValue({ data: { type: 'file', content: '', encoding: 'none', sha: 'BIG' } })
  const getBlob = vi.fn().mockResolvedValue({ data: { content: utf8ToBase64('large text') } })
  Object.assign(octokit.git, { getBlob })
  let read: string | null = null
  await commitFiles(asOctokit, {
    owner: 'o',
    repo: 'r',
    message: 'm',
    prepare: async (head) => {
      read = await head.readText('big.xml')
      return []
    },
  })
  expect(read).toBe('large text')
  expect(getBlob).toHaveBeenCalledWith(expect.objectContaining({ file_sha: 'BIG' }))
})

// Read and write books in a GitHub repository (layout: lib/books.ts).
//
// Reads go through fetchGitHubAPI (`/api/github/files`), like the rest of the
// app. Writes use commitFiles (lib/github-commit.ts) so that a page, its image
// and the updated book.json land in one commit.

import type { Octokit } from '@octokit/rest'
import { fetchGitHubAPI } from '@/lib/github-fetch'
import { browserOctokit, CSRF_HEADER } from '@/lib/github-routes'
import { isGitHubAnonymous, rawUrl } from '@/lib/github-anonymous'
import { base64ToUtf8 } from '@/lib/base64'
import { commitFiles, type CommitFile } from '@/lib/github-commit'
import {
  BOOK_FILE,
  BookFormatError,
  buildPageTei,
  isValidName,
  pagePath,
  parseBook,
  serializeBook,
  summarizePageTei,
  uploadedImagePath,
  type BookMeta,
  type NewPage,
  type PageSummary,
} from '@/lib/books'
import { parseGePage, serializeGePage, type GePage } from '@/lib/ge-profile'
import { revisionTime } from '@/lib/ge-edit'
import type { ErrorText } from '@/lib/error-text'
import {
  BooksIndexError,
  bookIndexEntry,
  bookOfPath,
  parseBooksIndex,
  serializeBooksIndex,
  setRevisionDescStatus,
  summarizeBookTei,
  type BooksIndex,
  type OcrBookStatus,
} from '@/lib/ocr-books'
import { applyAssignment, type Assignee, type AssignmentChange } from '@/lib/assignment-change'
import { applyCanvasEdit, canvasRowsOfDoc, hasCanvasChanges, readCanvasRows, type CanvasEdit, type CanvasRow } from '@/lib/canvas-workflow'
import { assertOnlyStatusEdit, newStatusChange, readStatusChanges, setStatusChangeText, StatusChangeError, type StatusChange } from '@/lib/status-change'

type Fetcher = (input: string) => Promise<Response>

export class BookStoreError extends Error {
  constructor(
    readonly code: 'not-found' | 'exists' | 'invalid-name' | 'unauthorized' | 'changed' | 'failed',
    message: string,
    readonly text?: ErrorText,
  ) {
    super(message)
    this.name = 'BookStoreError'
  }
}

export interface BookEntry {
  /** Folder name. */
  name: string
  meta: BookMeta
}

export interface BookListing {
  books: BookEntry[]
  /** Folders with a book.json that could not be read (shown so they are not silently missing). */
  broken: { name: string; error: string }[]
}

interface DirEntry {
  name: string
  path: string
  type: string
}

async function getJson(fetcher: Fetcher, owner: string, repo: string, path: string, branch?: string) {
  const q = new URLSearchParams({ owner, repo, path })
  if (branch) q.set('ref', branch)
  const res = await fetcher(`/api/github/files?${q.toString()}`)
  if (res.status === 404) return null
  if (res.status === 401) throw new BookStoreError('unauthorized', 'Please sign in again.', { key: 'signInAgain' })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    const detail = String(body?.details ?? body?.error ?? '')
    throw new BookStoreError('failed', `Could not read ${path || '/'} (HTTP ${res.status}) ${detail}`.trim(), {
      key: 'readFailed',
      values: { path: path || '/', status: res.status, detail },
    })
  }
  return res.json()
}

async function listDir(fetcher: Fetcher, owner: string, repo: string, path: string, branch?: string): Promise<DirEntry[] | null> {
  const body = await getJson(fetcher, owner, repo, path, branch)
  if (!body || body.type !== 'directory') return null
  return body.files as DirEntry[]
}

async function readText(fetcher: Fetcher, owner: string, repo: string, path: string, branch?: string): Promise<string | null> {
  const body = await getJson(fetcher, owner, repo, path, branch)
  if (!body || body.type !== 'file') return null
  const encoded = body.content?.content
  if (typeof encoded !== 'string') throw new BookStoreError('failed', `${path} came back without content`, { key: 'noContent', values: { path } })
  return base64ToUtf8(encoded)
}

/** Run `fn` over `items`, at most `limit` at a time, keeping the order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

/**
 * Every folder directly under `root` ("" = the repository root) that has a book.json.
 * A book's name is its folder's repository path: "bakin-letters" at the root, "genetic/bakin-letters" under genetic/.
 */
export async function listBooks(
  owner: string,
  repo: string,
  fetcher: Fetcher = fetchGitHubAPI,
  branch?: string,
  root = '',
): Promise<BookListing> {
  const entries = (await listDir(fetcher, owner, repo, root, branch)) ?? []
  const dirs = entries.filter((e) => e.type === 'dir' && !e.name.startsWith('.'))
  const results = await mapLimit(dirs, 6, async (dir) => {
    const name = root ? `${root}/${dir.name}` : dir.name
    try {
      const text = await readText(fetcher, owner, repo, `${name}/${BOOK_FILE}`, branch)
      if (text === null) return null
      return { name, meta: parseBook(text).meta }
    } catch (error) {
      if (error instanceof BookStoreError && error.code === 'unauthorized') throw error
      return { name, error: error instanceof Error ? error.message : String(error) }
    }
  })
  const listing: BookListing = { books: [], broken: [] }
  for (const r of results) {
    if (!r) continue
    if (r.meta) listing.books.push({ name: r.name, meta: r.meta })
    else listing.broken.push({ name: r.name, error: r.error ?? '' })
  }
  listing.books.sort((a, b) => a.meta.title.localeCompare(b.meta.title))
  return listing
}

/** The base64 content of a file in a contents API answer. Files over 1 MB come without it, so those are read as a blob. */
async function contentOf(body: { content?: { content?: unknown; encoding?: string; sha?: string } }, owner: string, repo: string, path: string, octokit?: Octokit): Promise<string> {
  let encoded = body.content?.content
  if ((typeof encoded !== 'string' || encoded === '') && body.content?.encoding === 'none' && body.content.sha) {
    try {
      const { data } = await (octokit ?? browserOctokit()).git.getBlob({ owner, repo, file_sha: body.content.sha })
      encoded = data.content
    } catch (error) {
      throw asStoreError(error)
    }
  }
  if (typeof encoded !== 'string') throw new BookStoreError('failed', `${path} came back without content`, { key: 'noContent', values: { path } })
  return encoded
}

/** A file as base64, so that it can be handed on byte for byte. An empty file is an error: no book is empty. */
export async function readFileBase64(owner: string, repo: string, path: string, branch?: string, fetcher: Fetcher = fetchGitHubAPI, octokit?: Octokit): Promise<string> {
  const body = await getJson(fetcher, owner, repo, path, branch)
  if (!body || body.type !== 'file') throw new BookStoreError('not-found', `${path} was not found`, { key: 'notFound', values: { path } })
  const encoded = (await contentOf(body, owner, repo, path, octokit)).replace(/\s+/g, '')
  if (!encoded) throw new BookStoreError('failed', `${path} came back without content`, { key: 'noContent', values: { path } })
  return encoded
}

/**
 * The books index of a file-per-book repository (lib/ocr-books.ts); null when the file does not exist yet.
 */
export async function readBooksIndex(
  owner: string,
  repo: string,
  indexPath: string,
  fetcher: Fetcher = fetchGitHubAPI,
  branch?: string,
  octokit?: Octokit,
): Promise<BooksIndex | null> {
  const body = await getJson(fetcher, owner, repo, indexPath, branch)
  if (!body || body.type !== 'file') return null
  const encoded = await contentOf(body, owner, repo, indexPath, octokit)
  try {
    return parseBooksIndex(base64ToUtf8(encoded))
  } catch (error) {
    if (error instanceof BooksIndexError) {
      throw new BookStoreError('failed', `${indexPath}: ${error.message}`, { key: 'indexInvalid', values: { path: indexPath, detail: error.message } })
    }
    throw error
  }
}

export interface BookDetail extends BookEntry {
  /** Pages in book order. `missing` = listed in book.json but no file. */
  pages: { name: string; path: string; missing: boolean }[]
  /** TEI files in the folder that book.json does not list. */
  unlisted: { name: string; path: string }[]
}

export async function getBook(owner: string, repo: string, name: string, fetcher: Fetcher = fetchGitHubAPI, branch?: string): Promise<BookDetail> {
  const [text, files] = await Promise.all([
    readText(fetcher, owner, repo, `${name}/${BOOK_FILE}`, branch),
    listDir(fetcher, owner, repo, name, branch),
  ])
  if (text === null) throw new BookStoreError('not-found', `${name}/${BOOK_FILE} was not found`, {
      key: 'notFound',
      values: { path: `${name}/${BOOK_FILE}` },
    })
  const { meta } = parseBook(text)
  const xml = new Set((files ?? []).filter((f) => f.type === 'file' && f.name.endsWith('.xml')).map((f) => f.name.slice(0, -4)))
  const pages = meta.pages.map((p) => ({ name: p, path: pagePath(name, p), missing: !xml.has(p) }))
  const listed = new Set(meta.pages)
  const unlisted = [...xml].filter((p) => !listed.has(p)).sort().map((p) => ({ name: p, path: pagePath(name, p) }))
  return { name, meta, pages, unlisted }
}

/** A page's TEI as text, or null when the file does not exist. */
export async function readPageText(owner: string, repo: string, path: string, fetcher: Fetcher = fetchGitHubAPI, branch?: string): Promise<string | null> {
  return readText(fetcher, owner, repo, path, branch)
}

/** The image and canvas of one page, from its TEI. */
export async function getPageSummary(owner: string, repo: string, path: string, fetcher: Fetcher = fetchGitHubAPI, branch?: string): Promise<PageSummary> {
  const text = await readText(fetcher, owner, repo, path, branch)
  return text === null ? {} : summarizePageTei(text)
}

function asStoreError(error: unknown): unknown {
  const status = (error as { status?: number })?.status
  if (status === 401) return new BookStoreError('unauthorized', 'Please sign in again.', { key: 'signInAgain' })
  return error
}

export async function createBook(
  owner: string,
  repo: string,
  name: string,
  meta: Omit<BookMeta, 'pages'>,
  octokit: Octokit = browserOctokit(),
  branch?: string,
): Promise<void> {
  // `name` may sit in a folder ("genetic/new-book", docs/plans/editor-modes.md); the new folder itself is checked.
  if (!isValidName(name.slice(name.lastIndexOf('/') + 1))) throw new BookStoreError('invalid-name', `"${name}" cannot be used as a folder name`, { key: 'invalidFolder', values: { name } })
  try {
    await commitFiles(octokit, {
      owner,
      repo,
      branch,
      message: `Add book ${name}`,
      prepare: async (head) => {
        if (await head.exists(name)) throw new BookStoreError('exists', `"${name}" already exists in the repository`, { key: 'folderExists', values: { name } })
        return [{ path: `${name}/${BOOK_FILE}`, content: serializeBook({ ...meta, pages: [] }) }]
      },
    })
  } catch (error) {
    throw asStoreError(error)
  }
}

export interface PageToAdd {
  page: NewPage
  /** Uploaded image as base64 JPEG; stored at `<book>/images/<page>.jpg`. */
  imageBase64?: string
}

/** Add pages at the end of the book, in one commit. */
export async function addPages(
  owner: string,
  repo: string,
  book: string,
  pages: PageToAdd[],
  { authority, now = new Date(), octokit = browserOctokit(), branch }: { authority?: string; now?: Date; octokit?: Octokit; branch?: string } = {},
): Promise<void> {
  if (pages.length === 0) return
  for (const { page } of pages) {
    if (!isValidName(page.name)) throw new BookStoreError('invalid-name', `"${page.name}" cannot be used as a page name`, {
        key: 'invalidPageName',
        values: { name: page.name },
      })
  }
  const names = pages.map((p) => p.page.name)
  if (new Set(names).size !== names.length) throw new BookStoreError('exists', 'Two new pages have the same name', { key: 'duplicateNewPages' })
  const message =
    pages.length === 1 ? `Add page ${names[0]} to ${book}` : `Add ${pages.length} pages to ${book} (${names[0]} … ${names.at(-1)})`
  try {
    await commitFiles(octokit, {
      owner,
      repo,
      branch,
      message,
      prepare: async (head) => {
        const text = await head.readText(`${book}/${BOOK_FILE}`)
        if (text === null) throw new BookStoreError('not-found', `${book}/${BOOK_FILE} was not found`, {
          key: 'notFound',
          values: { path: `${book}/${BOOK_FILE}` },
        })
        const { meta, extra } = parseBook(text)
        const existing = await Promise.all(names.map((n) => head.exists(pagePath(book, n))))
        const clash = names.filter((n, i) => existing[i] || meta.pages.includes(n))
        if (clash.length) throw new BookStoreError('exists', `These pages already exist: ${clash.join(', ')}`, {
            key: 'pagesExist',
            values: { names: clash.join(', ') },
          })
        const files: CommitFile[] = []
        for (const { page, imageBase64 } of pages) {
          if (imageBase64) files.push({ path: uploadedImagePath(book, page.name), content: imageBase64, encoding: 'base64' })
          files.push({ path: pagePath(book, page.name), content: buildPageTei({ name: book, title: meta.title, authority }, page, now) })
        }
        files.push({ path: `${book}/${BOOK_FILE}`, content: serializeBook({ ...meta, pages: [...meta.pages, ...names] }, extra) })
        return files
      },
    })
  } catch (error) {
    if (error instanceof BookFormatError) throw new BookStoreError('failed', error.message, error.text)
    throw asStoreError(error)
  }
}

/**
 * Save an edited genetic page in one commit. `expected` is the file's text as it
 * was opened: if the file on GitHub is no longer that text (someone else saved
 * it, or it was removed), nothing is written and a 'changed' error is thrown,
 * so a save never overwrites another person's work. Returns the text written,
 * which is the new `expected` for the next save.
 */
export async function savePage(
  owner: string,
  repo: string,
  path: string,
  {
    expected,
    page,
    now = new Date(),
    octokit = browserOctokit(),
    branch,
    login,
  }: { expected: string; page: GePage; now?: Date; octokit?: Octokit; branch?: string; login?: string },
): Promise<{ text: string; page: GePage }> {
  // The saver is recorded on the modified change (`who`); without a login the previous saver must not stay.
  const { updatedBy: _previous, ...rest } = page
  void _previous
  const saved: GePage = { ...rest, updated: revisionTime(now), ...(login ? { updatedBy: login } : {}) }
  // A status that differs from the opened file's is added to the history with who and when (docs/plans/workflow-status.md (b)).
  if (login && page.status !== statusOfText(expected)) saved.statusChanges = [newStatusChange(page.status ?? null, login, now), ...(page.statusChanges ?? [])]
  const text = serializeGePage(saved)
  try {
    await commitFiles(octokit, {
      owner,
      repo,
      branch,
      message: `Edit ${path}`,
      prepare: async (head) => {
        const current = await head.readText(path)
        if (current !== expected) {
          throw new BookStoreError(
            'changed',
            current === null ? `${path} is no longer in the repository` : `${path} was changed on GitHub after it was opened`,
            { key: current === null ? 'pageGone' : 'pageChanged', values: { path } },
          )
        }
        return [{ path, content: text }]
      },
    })
  } catch (error) {
    throw asStoreError(error)
  }
  return { text, page: saved }
}

function statusOfText(xml: string): GePage['status'] {
  try {
    return parseGePage(xml).status
  } catch {
    return undefined
  }
}

/**
 * Set a book's status in a file-per-book repository (docs/plans/ocr-books.md, Stage 2). One commit writes the
 * book file, changed only in its `<revisionDesc>` start tag, and that book's entry in the index. Both are read
 * at the branch head just before the commit, so other books' entries and other people's saves are kept.
 * The text being edited in the OCR editor is not part of this commit; it keeps the new status in memory and
 * writes it with the next text save.
 */
/** True when some page of the book has its own status (a `change/@target`) that differs from `status`. */
function pagesDiffer(xml: string, status: OcrBookStatus | null, parser: DOMParser): boolean {
  const doc = parser.parseFromString(xml, 'application/xml')
  const rev = doc.getElementsByTagNameNS('http://www.tei-c.org/ns/1.0', 'revisionDesc')[0]
  if (!hasCanvasChanges(readStatusChanges(rev))) return false
  return canvasRowsOfDoc(doc).some((r) => (r.status ?? null) !== status)
}

export async function setFileBookStatus(owner: string, repo: string, path: string, status: OcrBookStatus | null, options: StatusOptions): Promise<StatusChange | null> {
  return (await writeStatuses(owner, repo, [path], status, options)).changes[path] ?? null
}

/**
 * The same for several books, in ONE commit. A book whose pages differ is left as it is, since the whole-book status
 * would take the place of theirs; `mixed` has those.
 */
export function setFileBookStatuses(
  owner: string,
  repo: string,
  paths: readonly string[],
  status: OcrBookStatus | null,
  options: StatusOptions,
): Promise<{ changes: Record<string, StatusChange>; mixed: string[] }> {
  return writeStatuses(owner, repo, paths, status, options, true)
}

interface StatusOptions {
  dir: string
  index: string
  now?: Date
  octokit?: Octokit
  branch?: string
  parser?: DOMParser
  login: string
}

/** True when the pages of the book do not all have the same status. */
function pagesMixed(xml: string, parser: DOMParser): boolean {
  return new Set(canvasRowsOfDoc(parser.parseFromString(xml, 'application/xml')).map((r) => r.status ?? null)).size > 1
}

async function writeStatuses(
  owner: string,
  repo: string,
  paths: readonly string[],
  status: OcrBookStatus | null,
  { dir, index, now = new Date(), octokit = browserOctokit(), branch, parser = new DOMParser(), login }: StatusOptions,
  leaveMixed = false,
): Promise<{ changes: Record<string, StatusChange>; mixed: string[] }> {
  const names = paths.map((path) => {
    const name = bookOfPath(dir, path)
    if (!name) throw new BookStoreError('failed', `${path} is not a book file in ${dir || 'the repository root'}`, { key: 'notBookFile', values: { path } })
    return name
  })
  let changes: Record<string, StatusChange> = {}
  let mixed: string[] = []
  if (paths.length === 0) return { changes, mixed }
  try {
    await commitFiles(octokit, {
      owner,
      repo,
      branch,
      message: `Set status of ${paths.length === 1 ? paths[0] : `${paths.length} books`} to ${status ?? 'not set'}`,
      prepare: async (head) => {
        changes = {}
        mixed = []
        const indexText = await head.readText(index)
        if (indexText === null) throw new BookStoreError('not-found', `${index} was not found`, { key: 'notFound', values: { path: index } })
        const files: CommitFile[] = []
        let books: BooksIndex | undefined
        for (const [i, path] of paths.entries()) {
          const xml = await head.readText(path)
          if (xml === null) throw new BookStoreError('not-found', `${path} was not found`, { key: 'notFound', values: { path } })
          try {
            books ??= parseBooksIndex(indexText)
            if (leaveMixed && pagesMixed(xml, parser)) {
              mixed.push(path)
              continue
            }
            let edited = setRevisionDescStatus(xml, status, parser)
            // Who and when, only when the status really changes: one line is added to the history
            // (docs/plans/status-by.md, docs/plans/workflow-status.md (b)).
            // Also when `@status` is already so but some pages were given another status one by one (Stage 5b): the
            // new whole-book line is then the latest for every page.
            if (edited !== xml || pagesDiffer(xml, status, parser)) {
              const change = newStatusChange(status, login, now)
              edited = setStatusChangeText(edited, change, parser)
              assertOnlyStatusEdit(xml, edited, change)
              changes[path] = change
            }
            const old = books.books[names[i]]
            const entry = bookIndexEntry(path, edited, parser)
            if (edited !== xml) {
              files.push({ path, content: edited })
              entry.updated = revisionTime(now)
            } else if (old?.updated) {
              entry.updated = old.updated
            }
            books.books[names[i]] = entry
          } catch (error) {
            if (error instanceof BooksIndexError || error instanceof StatusChangeError) {
              throw new BookStoreError('failed', `${path}: ${error.message}`, { key: 'statusNotSet', values: { path, detail: error.message } })
            }
            throw error
          }
        }
        const nextIndex = serializeBooksIndex(books!)
        if (nextIndex !== indexText) files.push({ path: index, content: nextIndex })
        return files
      },
    })
  } catch (error) {
    throw asStoreError(error)
  }
  return { changes, mixed }
}

/**
 * Assign books to someone (null clears), in ONE commit: every changed book file and the index
 * (docs/plans/workflow-status.md (c)). Each file gets one inserted `change[@type="assignment"]` line and
 * nothing else; a book that already has that assignee is left out. Returns what was written for each book
 * (the changes, newest first is the caller's job: one new change per book). Throws before anything is
 * committed when any book cannot be edited safely.
 */
export async function setFileBookAssignments(
  owner: string,
  repo: string,
  paths: readonly string[],
  assignee: Assignee | null,
  {
    dir,
    index,
    now = new Date(),
    octokit = browserOctokit(),
    branch,
    parser = new DOMParser(),
    login,
  }: { dir: string; index: string; now?: Date; octokit?: Octokit; branch?: string; parser?: DOMParser; login: string },
): Promise<Record<string, AssignmentChange>> {
  const names = paths.map((path) => {
    const name = bookOfPath(dir, path)
    if (!name) throw new BookStoreError('failed', `${path} is not a book file in ${dir || 'the repository root'}`, { key: 'notBookFile', values: { path } })
    return name
  })
  if (paths.length === 0) return {}
  const recorded: Record<string, AssignmentChange> = {}
  const label = assignee ? (assignee.login ?? assignee.name ?? '') : ''
  try {
    await commitFiles(octokit, {
      owner,
      repo,
      branch,
      message: paths.length === 1
        ? `${assignee ? `Assign ${paths[0]} to ${label}` : `Clear the assignee of ${paths[0]}`}`
        : `${assignee ? `Assign ${paths.length} books to ${label}` : `Clear the assignee of ${paths.length} books`}`,
      prepare: async (head) => {
        for (const k of Object.keys(recorded)) delete recorded[k]
        const indexText = await head.readText(index)
        if (indexText === null) throw new BookStoreError('not-found', `${index} was not found`, { key: 'notFound', values: { path: index } })
        let books: BooksIndex
        try {
          books = parseBooksIndex(indexText)
        } catch (error) {
          if (error instanceof BooksIndexError) throw new BookStoreError('failed', `${index}: ${error.message}`, { key: 'assignmentNotSet', values: { path: index, detail: error.message } })
          throw error
        }
        const files: CommitFile[] = []
        for (let i = 0; i < paths.length; i++) {
          const path = paths[i]
          const xml = await head.readText(path)
          if (xml === null) throw new BookStoreError('not-found', `${path} was not found`, { key: 'notFound', values: { path } })
          try {
            const applied = applyAssignment(xml, assignee, login, now, parser)
            if (!applied) continue // already so: no new line
            const edited = applied.text
            recorded[path] = applied.change
            files.push({ path, content: edited })
            const entry = bookIndexEntry(path, edited, parser)
            entry.updated = revisionTime(now)
            books.books[names[i]] = entry
          } catch (error) {
            if (error instanceof BooksIndexError || error instanceof StatusChangeError) {
              throw new BookStoreError('failed', `${path}: ${error.message}`, { key: 'assignmentNotSet', values: { path, detail: error.message } })
            }
            throw error
          }
        }
        if (files.length === 0) return []
        const nextIndex = serializeBooksIndex(books)
        if (nextIndex !== indexText) files.push({ path: index, content: nextIndex })
        return files
      },
    })
  } catch (error) {
    throw asStoreError(error)
  }
  return recorded
}

/** What the canvas list of an OCR book needs, read from its book file. */
export interface BookCanvases {
  title: string
  manifest?: string
  rows: CanvasRow[]
}

/**
 * The canvases of an OCR book (one TEI file per book), with the status and assignee of each
 * (docs/plans/workflow-status.md, Stage 5b). Reads the whole book file; past 1 MB it comes as a blob.
 */
export async function readBookCanvases(
  owner: string,
  repo: string,
  path: string,
  fetcher: Fetcher = fetchGitHubAPI,
  branch?: string,
  octokit?: Octokit,
  parser: DOMParser = new DOMParser(),
): Promise<BookCanvases | null> {
  const body = await getJson(fetcher, owner, repo, path, branch)
  if (!body || body.type !== 'file') return null
  let encoded: unknown = body.content?.content
  if ((typeof encoded !== 'string' || encoded === '') && body.content?.encoding === 'none' && body.content?.sha) {
    try {
      const { data } = await (octokit ?? browserOctokit()).git.getBlob({ owner, repo, file_sha: body.content.sha })
      encoded = data.content
    } catch (error) {
      throw asStoreError(error)
    }
  }
  if (typeof encoded !== 'string') throw new BookStoreError('failed', `${path} came back without content`, { key: 'noContent', values: { path } })
  const xml = base64ToUtf8(encoded)
  try {
    const summary = summarizeBookTei(xml, parser)
    return { title: summary.title, ...(summary.manifest ? { manifest: summary.manifest } : {}), rows: readCanvasRows(xml, parser) }
  } catch (error) {
    if (error instanceof BooksIndexError || error instanceof StatusChangeError) {
      throw new BookStoreError('failed', `${path}: ${error.message}`, { key: 'bookNotRead', values: { path, detail: error.message } })
    }
    throw error
  }
}

/**
 * Give some canvases of one OCR book a status and/or an assignee, in ONE commit: the book file (one inserted line
 * per kind, naming the canvases that change; `@status` and everything else stay) and the book's index entry
 * (docs/plans/workflow-status.md, Stage 5b). Refuses, before committing, a canvas that has no `xml:id`. Returns what
 * was written, or null when every canvas already had those values (nothing is committed then).
 */
export async function setFileCanvasEdits(
  owner: string,
  repo: string,
  path: string,
  edit: CanvasEdit,
  {
    dir,
    index,
    now = new Date(),
    octokit = browserOctokit(),
    branch,
    parser = new DOMParser(),
    login,
  }: { dir: string; index: string; now?: Date; octokit?: Octokit; branch?: string; parser?: DOMParser; login: string },
): Promise<{ status?: StatusChange; assignment?: AssignmentChange } | null> {
  const name = bookOfPath(dir, path)
  if (!name) throw new BookStoreError('failed', `${path} is not a book file in ${dir || 'the repository root'}`, { key: 'notBookFile', values: { path } })
  let written: { status?: StatusChange; assignment?: AssignmentChange } | null = null
  const what = [edit.status !== undefined ? `status ${edit.status ?? 'not set'}` : '', edit.assignee !== undefined ? `assignee ${edit.assignee ? (edit.assignee.login ?? edit.assignee.name) : 'nobody'}` : ''].filter(Boolean).join(', ')
  try {
    await commitFiles(octokit, {
      owner,
      repo,
      branch,
      message: `Set ${what} for ${edit.ids.length} canvas${edit.ids.length === 1 ? '' : 'es'} of ${path}`,
      prepare: async (head) => {
        written = null
        const [xml, indexText] = await Promise.all([head.readText(path), head.readText(index)])
        if (xml === null) throw new BookStoreError('not-found', `${path} was not found`, { key: 'notFound', values: { path } })
        if (indexText === null) throw new BookStoreError('not-found', `${index} was not found`, { key: 'notFound', values: { path: index } })
        let books: BooksIndex
        let applied: ReturnType<typeof applyCanvasEdit>
        try {
          books = parseBooksIndex(indexText)
          applied = applyCanvasEdit(xml, edit, login, now, parser)
        } catch (error) {
          if (error instanceof BooksIndexError || error instanceof StatusChangeError) {
            throw new BookStoreError('failed', `${path}: ${error.message}`, { key: 'canvasNotSet', values: { path, detail: error.message } })
          }
          throw error
        }
        if (!applied) return []
        written = { ...(applied.status ? { status: applied.status } : {}), ...(applied.assignment ? { assignment: applied.assignment } : {}) }
        const entry = bookIndexEntry(path, applied.text, parser)
        entry.updated = revisionTime(now)
        books.books[name] = entry
        const files: CommitFile[] = [{ path, content: applied.text }]
        const nextIndex = serializeBooksIndex(books)
        if (nextIndex !== indexText) files.push({ path: index, content: nextIndex })
        return files
      },
    })
  } catch (error) {
    throw asStoreError(error)
  }
  return written
}

/**
 * Assign pages (genetic layout, one TEI file per page) to someone, in ONE commit of all changed page files
 * (docs/plans/workflow-status.md, Stage 5a). The assignment is written into each page's own `revisionDesc`
 * (nothing in book.json). Pages that already have that assignee are left out; if none changes nothing is
 * committed. Throws before committing when any page cannot be edited safely. Returns the change written per path.
 */
export async function setPageAssignments(
  owner: string,
  repo: string,
  paths: readonly string[],
  assignee: Assignee | null,
  {
    now = new Date(),
    octokit = browserOctokit(),
    branch,
    parser = new DOMParser(),
    login,
  }: { now?: Date; octokit?: Octokit; branch?: string; parser?: DOMParser; login: string },
): Promise<Record<string, AssignmentChange>> {
  if (paths.length === 0) return {}
  const recorded: Record<string, AssignmentChange> = {}
  const label = assignee ? (assignee.login ?? assignee.name ?? '') : ''
  try {
    await commitFiles(octokit, {
      owner,
      repo,
      branch,
      message: paths.length === 1
        ? (assignee ? `Assign ${paths[0]} to ${label}` : `Clear the assignee of ${paths[0]}`)
        : (assignee ? `Assign ${paths.length} pages to ${label}` : `Clear the assignee of ${paths.length} pages`),
      prepare: async (head) => {
        for (const k of Object.keys(recorded)) delete recorded[k]
        const files: CommitFile[] = []
        for (const path of paths) {
          const xml = await head.readText(path)
          if (xml === null) throw new BookStoreError('not-found', `${path} was not found`, { key: 'notFound', values: { path } })
          try {
            const applied = applyAssignment(xml, assignee, login, now, parser)
            if (!applied) continue
            recorded[path] = applied.change
            files.push({ path, content: applied.text })
          } catch (error) {
            if (error instanceof StatusChangeError) {
              throw new BookStoreError('failed', `${path}: ${error.message}`, { key: 'assignmentNotSet', values: { path, detail: error.message } })
            }
            throw error
          }
        }
        return files
      },
    })
  } catch (error) {
    throw asStoreError(error)
  }
  return recorded
}

/**
 * Give pages (genetic layout, one TEI file per page) a status and/or an assignee, in ONE commit of all changed page
 * files (docs/plans/workflow-status.md, Stage 5b). `undefined` leaves a value alone, `null` clears it. A page whose
 * value already is the wanted one is left out; if none changes nothing is committed. Throws before committing when
 * a page cannot be edited safely. Returns, per path, the changes written.
 */
export async function setPageEdits(
  owner: string,
  repo: string,
  paths: readonly string[],
  edit: { status?: string | null; assignee?: Assignee | null },
  {
    now = new Date(),
    octokit = browserOctokit(),
    branch,
    parser = new DOMParser(),
    login,
  }: { now?: Date; octokit?: Octokit; branch?: string; parser?: DOMParser; login: string },
): Promise<Record<string, { status?: StatusChange; assignment?: AssignmentChange }>> {
  if (paths.length === 0) return {}
  const recorded: Record<string, { status?: StatusChange; assignment?: AssignmentChange }> = {}
  const what = [edit.status !== undefined ? `status ${edit.status ?? 'not set'}` : '', edit.assignee !== undefined ? `assignee ${edit.assignee ? (edit.assignee.login ?? edit.assignee.name) : 'nobody'}` : ''].filter(Boolean).join(', ')
  try {
    await commitFiles(octokit, {
      owner,
      repo,
      branch,
      message: `Set ${what} for ${paths.length} page${paths.length === 1 ? '' : 's'}`,
      prepare: async (head) => {
        for (const k of Object.keys(recorded)) delete recorded[k]
        const files: CommitFile[] = []
        for (const path of paths) {
          const xml = await head.readText(path)
          if (xml === null) throw new BookStoreError('not-found', `${path} was not found`, { key: 'notFound', values: { path } })
          try {
            let text = xml
            const done: { status?: StatusChange; assignment?: AssignmentChange } = {}
            if (edit.status !== undefined) {
              const edited = setRevisionDescStatus(text, edit.status, parser)
              if (edited !== text) {
                const change = newStatusChange(edit.status, login, now)
                const withLine = setStatusChangeText(edited, change, parser)
                assertOnlyStatusEdit(text, withLine, change)
                text = withLine
                done.status = change
              }
            }
            if (edit.assignee !== undefined) {
              const applied = applyAssignment(text, edit.assignee, login, now, parser)
              if (applied) {
                text = applied.text
                done.assignment = applied.change
              }
            }
            if (text === xml) continue
            recorded[path] = done
            files.push({ path, content: text })
          } catch (error) {
            if (error instanceof StatusChangeError || error instanceof BooksIndexError) {
              throw new BookStoreError('failed', `${path}: ${error.message}`, { key: 'canvasNotSet', values: { path, detail: error.message } })
            }
            throw error
          }
        }
        return files
      },
    })
  } catch (error) {
    throw asStoreError(error)
  }
  return recorded
}

/**
 * An image stored in the (private) repository, as an object URL. Plain URLs to
 * a private repository do not work, so it is read through the API with the
 * user's session. The caller revokes the URL.
 */
export async function repoImageObjectUrl(owner: string, repo: string, path: string, branch?: string): Promise<string> {
  const encoded = path.split('/').map(encodeURIComponent).join('/')
  const refQuery = branch ? `?ref=${encodeURIComponent(branch)}` : ''
  // Signed out: straight from raw.githubusercontent.com (public repositories only; no API limit).
  const res = isGitHubAnonymous()
    ? await fetch(rawUrl(owner, repo, path, branch), { credentials: 'omit' })
    : await fetch(`/api/gh/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encoded}${refQuery}`, {
        headers: { accept: 'application/vnd.github.raw', [CSRF_HEADER]: '1' },
        credentials: 'same-origin',
      })
  if (!res.ok) throw new BookStoreError(res.status === 404 ? 'not-found' : 'failed', `Could not read ${path} (HTTP ${res.status})`, {
      key: 'readFailed',
      values: { path, status: res.status, detail: '' },
    })
  return URL.createObjectURL(await res.blob())
}

// Books where one TEI file is one book (layout "file-per-book", docs/plans/ocr-books.md).
//
// The book list reads one index file instead of opening every book file (about 1 GB for the first
// repository). The book files stay the source of truth: the status is `revisionDesc/@status` in each file,
// and the index is a cache built by scripts/books-index.ts.
//
// This module is pure and imports nothing at run time, so the Node script can load it directly
// (`node scripts/books-index.ts`, type stripping) as well as the browser app.

/** Book status values, the same as the genetic page status (`GE_PAGE_STATUSES` in lib/ge-profile.ts). */
export const OCR_BOOK_STATUSES = ['todo', 'in-progress', 'done'] as const
export type OcrBookStatus = (typeof OCR_BOOK_STATUSES)[number]

export const BOOKS_INDEX_VERSION = 1

export interface BooksIndexEntry {
  /** Path of the book file in the repository, e.g. "docs/001-01.xml". */
  file: string
  title: string
  /** IIIF manifest of the book, when the file names one. */
  manifest?: string
  /** Number of pages (facsimile surfaces, or page breaks when there are no surfaces). */
  pages: number
  /** Absent = not set yet. */
  status?: OcrBookStatus
  /** When the book file last changed (last commit touching it, or the editor's save), ISO 8601. */
  updated?: string
}

export interface BooksIndex {
  version: typeof BOOKS_INDEX_VERSION
  /** Keyed by book name: the file name without ".xml", e.g. "001-01". */
  books: Record<string, BooksIndexEntry>
}

export class BooksIndexError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BooksIndexError'
  }
}

export function isOcrBookStatus(value: unknown): value is OcrBookStatus {
  return typeof value === 'string' && (OCR_BOOK_STATUSES as readonly string[]).includes(value)
}

/** "001-01.xml" → "001-01"; null for anything that is not a TEI file. */
export function bookNameOf(fileName: string): string | null {
  const m = /^(.+)\.xml$/.exec(fileName)
  return m && !m[1].includes('/') ? m[1] : null
}

/** Book files in `dir` (no recursion): `dir/<name>.xml`. */
export function bookFilePath(dir: string, fileName: string): string {
  return dir ? `${dir}/${fileName}` : fileName
}

/** Natural order for shelf numbers: "001-02" < "001-10", "054-05_1_" next to "054-05". */
export function compareBookNames(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true })
}

export function parseBooksIndex(text: string): BooksIndex {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new BooksIndexError('The books index is not valid JSON')
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new BooksIndexError('The books index must be a JSON object')
  }
  const obj = data as Record<string, unknown>
  if (obj.version !== BOOKS_INDEX_VERSION) {
    throw new BooksIndexError(`The books index has version ${JSON.stringify(obj.version)}; this editor reads version ${BOOKS_INDEX_VERSION}`)
  }
  const books = obj.books
  if (typeof books !== 'object' || books === null || Array.isArray(books)) {
    throw new BooksIndexError('"books" in the books index must be an object')
  }
  const out: Record<string, BooksIndexEntry> = {}
  for (const [name, raw] of Object.entries(books as Record<string, unknown>)) {
    const bad = (why: string) => new BooksIndexError(`Book "${name}" in the books index ${why}`)
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw bad('is not an object')
    const e = raw as Record<string, unknown>
    if (typeof e.file !== 'string' || e.file === '') throw bad('has no "file"')
    if (typeof e.title !== 'string') throw bad('has no "title"')
    if (typeof e.pages !== 'number' || !Number.isInteger(e.pages) || e.pages < 0) throw bad('has no page count')
    if (e.manifest !== undefined && typeof e.manifest !== 'string') throw bad('has a "manifest" that is not a string')
    if (e.status !== undefined && !isOcrBookStatus(e.status)) throw bad(`has an unknown status ${JSON.stringify(e.status)}`)
    if (e.updated !== undefined && typeof e.updated !== 'string') throw bad('has an "updated" that is not a string')
    const entry: BooksIndexEntry = { file: e.file, title: e.title, pages: e.pages }
    if (e.manifest) entry.manifest = e.manifest as string
    if (e.status) entry.status = e.status as OcrBookStatus
    if (e.updated) entry.updated = e.updated as string
    out[name] = entry
  }
  return { version: BOOKS_INDEX_VERSION, books: out }
}

/**
 * The index as text: books in natural order, one book per line, so a status change is a one-line diff
 * and two saves of different books merge cleanly.
 */
export function serializeBooksIndex(index: BooksIndex): string {
  const names = Object.keys(index.books).sort(compareBookNames)
  const lines = names.map((name) => {
    const e = index.books[name]
    const entry: Record<string, unknown> = { file: e.file, title: e.title }
    if (e.manifest) entry.manifest = e.manifest
    entry.pages = e.pages
    if (e.status) entry.status = e.status
    if (e.updated) entry.updated = e.updated
    return `    ${JSON.stringify(name)}: ${JSON.stringify(entry)}`
  })
  const books = lines.length ? `{\n${lines.join(',\n')}\n  }` : '{}'
  return `{\n  "version": ${BOOKS_INDEX_VERSION},\n  "books": ${books}\n}\n`
}

export interface BookFileSummary {
  title: string
  manifest?: string
  pages: number
  /** `revisionDesc/@status` when it is a known value. */
  status?: OcrBookStatus
  /** `revisionDesc/@status` when present but not a known value (reported, not indexed). */
  unknownStatus?: string
}

const TEI_NS = 'http://www.tei-c.org/ns/1.0'

/** Read what the list needs from a whole book file. Throws BooksIndexError when it is not TEI. */
export function summarizeBookTei(xml: string, parser: DOMParser): BookFileSummary {
  const doc = parser.parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new BooksIndexError('not well-formed XML')
  const root = doc.documentElement
  if (!root || root.localName !== 'TEI' || root.namespaceURI !== TEI_NS) throw new BooksIndexError('not a TEI document')
  const first = (parent: Element | Document, name: string): Element | null => parent.getElementsByTagNameNS(TEI_NS, name)[0] ?? null
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

  const header = first(doc, 'teiHeader')
  const titleStmt = header ? first(header, 'titleStmt') : null
  const title = text(titleStmt ? first(titleStmt, 'title') : null)

  let manifest: string | undefined
  if (header) {
    for (const idno of Array.from(header.getElementsByTagNameNS(TEI_NS, 'idno'))) {
      if (idno.getAttribute('type') === 'URI' && text(idno)) {
        manifest = text(idno)
        break
      }
    }
  }
  const facsimile = first(doc, 'facsimile')
  if (!manifest) manifest = facsimile?.getAttribute('sameAs')?.trim() || undefined

  const surfaces = facsimile ? facsimile.getElementsByTagNameNS(TEI_NS, 'surface').length : 0
  const textEl = first(doc, 'text')
  const pbs = textEl ? textEl.getElementsByTagNameNS(TEI_NS, 'pb').length : 0

  const summary: BookFileSummary = { title, pages: surfaces > 0 ? surfaces : pbs }
  if (manifest) summary.manifest = manifest
  const revisionDesc = header ? first(header, 'revisionDesc') : null
  const status = revisionDesc?.getAttribute('status')
  if (status) {
    if (isOcrBookStatus(status)) summary.status = status
    else summary.unknownStatus = status
  }
  return summary
}

export interface StatusCounts {
  unset: number
  todo: number
  'in-progress': number
  done: number
  total: number
}

export function countBookStatuses(entries: Iterable<BooksIndexEntry>): StatusCounts {
  const counts: StatusCounts = { unset: 0, todo: 0, 'in-progress': 0, done: 0, total: 0 }
  for (const e of entries) {
    counts[e.status ?? 'unset']++
    counts.total++
  }
  return counts
}

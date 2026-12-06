// Books where one TEI file is one book (layout "file-per-book", docs/plans/ocr-books.md).
//
// The book list reads one index file instead of opening every book file (about 1 GB for the first
// repository). The book files stay the source of truth: the status is `revisionDesc/@status` in each file,
// and the index is a cache built by scripts/books-index.ts.
//
// This module is pure and imports nothing at run time, so the Node script can load it directly
// (`node scripts/books-index.ts`, type stripping) as well as the browser app. Its one import is pure too.

import { headerStatusChange, headerStatusChanges, latestChangePerStatus, readStatusChanges, withHeaderStatusChange, type StatusChange } from './status-change.ts'
import { currentAssignee, headerAssignmentChanges, readAssignmentChanges, withHeaderAssignmentChange, type AssignmentChange } from './assignment-change.ts'
import { canvasRowsOfDoc, hasCanvasChanges, summarizeCanvasRows, type CanvasSummary } from './canvas-workflow.ts'
import { DEFAULT_STATUSES, isStatusId, statusValue, tallyStatuses, type StatusTally, type WorkflowStatus } from './workflow-statuses.ts'

/**
 * A book status: an id of the repository's status list (`.tei-editor.json`, lib/workflow-statuses.ts).
 * A value read from a file or the index can be any string, also one that is not in the list.
 */
export type OcrBookStatus = string

/** Version written. The reader also accepts 1 (no `stages`). */
export const BOOKS_INDEX_VERSION = 2
const BOOKS_INDEX_READABLE_VERSIONS = [1, 2]

/** Who and when, for one status. */
export interface StatusStage {
  by: string
  at: string
}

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
  /** GitHub login of who last changed the status (`change[@type="status"]/@who`, lib/status-change.ts). */
  statusBy?: string
  /** When the status was last changed (`change[@type="status"]/@when`), ISO 8601. */
  statusAt?: string
  /** For each status id, the latest change that set it (version 2); `by` is empty when `@who` names nobody. */
  stages?: Record<string, StatusStage>
  /** The current assignee: a GitHub login or free text (latest `change[@type="assignment"]`, lib/assignment-change.ts). Absent = nobody. */
  assignee?: string
  /**
   * Only for a book some of whose canvases have their own status or assignee (`change/@target`, Stage 5b); the
   * fields above then describe the whole book. Canvases per status id as written (ids that occur only)...
   */
  statusCounts?: Record<string, number>
  /** ...the canvases with no status (written only with `statusCounts`)... */
  statusUnset?: number
  /** ...and, when the canvases have different assignees, the distinct ones ("several"); `assignee` is then absent. */
  assignees?: string[]
}

export interface BooksIndex {
  version: 1 | typeof BOOKS_INDEX_VERSION
  /** Keyed by book name: the file name without ".xml", e.g. "001-01". */
  books: Record<string, BooksIndexEntry>
}

export class BooksIndexError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BooksIndexError'
  }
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
  if (typeof obj.version !== 'number' || !BOOKS_INDEX_READABLE_VERSIONS.includes(obj.version)) {
    throw new BooksIndexError(`The books index has version ${JSON.stringify(obj.version)}; this editor reads versions ${BOOKS_INDEX_READABLE_VERSIONS.join(' and ')}`)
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
    // Any id is accepted: whether it is in the status list is for the screens to say (shown as "unknown status").
    if (e.status !== undefined && typeof e.status !== 'string') throw bad('has a "status" that is not a string')
    if (e.updated !== undefined && typeof e.updated !== 'string') throw bad('has an "updated" that is not a string')
    if (e.statusBy !== undefined && typeof e.statusBy !== 'string') throw bad('has a "statusBy" that is not a string')
    if (e.statusAt !== undefined && typeof e.statusAt !== 'string') throw bad('has a "statusAt" that is not a string')
    if (e.assignee !== undefined && typeof e.assignee !== 'string') throw bad('has an "assignee" that is not a string')
    if (e.statusUnset !== undefined && (typeof e.statusUnset !== 'number' || !Number.isInteger(e.statusUnset) || e.statusUnset < 0)) throw bad('has a "statusUnset" that is not a count')
    if (e.assignees !== undefined && (!Array.isArray(e.assignees) || e.assignees.some((a) => typeof a !== 'string'))) throw bad('has "assignees" that is not a list of strings')
    const entry: BooksIndexEntry = { file: e.file, title: e.title, pages: e.pages }
    if (e.stages !== undefined) {
      if (typeof e.stages !== 'object' || e.stages === null || Array.isArray(e.stages)) throw bad('has "stages" that is not an object')
      const stages: Record<string, StatusStage> = {}
      for (const [id, v] of Object.entries(e.stages as Record<string, unknown>)) {
        const st = v as Record<string, unknown> | null
        if (typeof st !== 'object' || st === null || typeof st.at !== 'string' || (st.by !== undefined && typeof st.by !== 'string')) {
          throw bad(`has a "stages" entry "${id}" that is not {by, at}`)
        }
        stages[id] = { by: (st.by as string | undefined) ?? '', at: st.at }
      }
      if (Object.keys(stages).length) entry.stages = stages
    }
    if (e.statusCounts !== undefined) {
      const c = e.statusCounts as Record<string, unknown> | null
      if (typeof c !== 'object' || c === null || Array.isArray(c) || Object.values(c).some((n) => typeof n !== 'number' || !Number.isInteger(n) || n < 0)) {
        throw bad('has "statusCounts" that is not an object of counts')
      }
      entry.statusCounts = c as Record<string, number>
    }
    if (e.statusUnset) entry.statusUnset = e.statusUnset as number
    if (Array.isArray(e.assignees) && e.assignees.length) entry.assignees = e.assignees as string[]
    if (e.manifest) entry.manifest = e.manifest as string
    if (e.status) entry.status = e.status as OcrBookStatus
    if (e.updated) entry.updated = e.updated as string
    if (e.statusBy) entry.statusBy = e.statusBy as string
    if (e.statusAt) entry.statusAt = e.statusAt as string
    if (e.assignee) entry.assignee = e.assignee as string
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
    if (e.statusBy) entry.statusBy = e.statusBy
    if (e.statusAt) entry.statusAt = e.statusAt
    if (e.stages) entry.stages = e.stages
    if (e.assignee) entry.assignee = e.assignee
    if (e.statusCounts) entry.statusCounts = e.statusCounts
    if (e.statusUnset) entry.statusUnset = e.statusUnset
    if (e.assignees?.length) entry.assignees = e.assignees
    return `    ${JSON.stringify(name)}: ${JSON.stringify(entry)}`
  })
  const books = lines.length ? `{\n${lines.join(',\n')}\n  }` : '{}'
  return `{\n  "version": ${BOOKS_INDEX_VERSION},\n  "books": ${books}\n}\n`
}

export interface BookFileSummary {
  title: string
  manifest?: string
  pages: number
  /** `revisionDesc/@status`, as written (also a value that is not in the status list). */
  status?: OcrBookStatus
  /** The last status change recorded in the file, if any. */
  statusChange?: StatusChange
  /** Every status change in the file, newest first. */
  statusChanges?: StatusChange[]
  /** Every assignment change in the file, newest first (lib/assignment-change.ts). */
  assignmentChanges?: AssignmentChange[]
  /** Per-canvas values, only when some change names canvases (`@target`); see lib/canvas-workflow.ts. */
  canvas?: CanvasSummary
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
  const status = statusValue(revisionDesc?.getAttribute('status'))
  if (status) summary.status = status
  const changes = readStatusChanges(revisionDesc)
  if (changes.length) {
    summary.statusChange = changes[0]
    summary.statusChanges = changes
  }
  const assignments = readAssignmentChanges(revisionDesc)
  if (assignments.length) summary.assignmentChanges = assignments
  if (hasCanvasChanges(changes) || hasCanvasChanges(assignments)) summary.canvas = summarizeCanvasRows(canvasRowsOfDoc(doc))
  return summary
}

/** Books per status of the list; books with no status and with a status not in the list are counted apart. */
export type StatusCounts = StatusTally

export function countBookStatuses(entries: Iterable<BooksIndexEntry>, statuses: readonly WorkflowStatus[] = DEFAULT_STATUSES): StatusCounts {
  return tallyStatuses(Array.from(entries, (e) => e.status), statuses)
}

// ---- Setting a book's status (Stage 2) ----

/** The book a repository file is, under a file-per-book layout; null when the file is not a book. */
export function bookOfPath(dir: string, path: string): string | null {
  const slash = path.lastIndexOf('/')
  const parent = slash < 0 ? '' : path.slice(0, slash)
  if (parent !== dir.replace(/\/+$/, '')) return null
  return bookNameOf(path.slice(slash + 1))
}

const REVISION_DESC_START = /<revisionDesc(?=[\s/>])[^>]*>/g
const STATUS_ATTR = /\sstatus\s*=\s*("[^"]*"|'[^']*')/g

/**
 * Set (or, with null, remove) `@status` on the book's `revisionDesc`, as a text edit of its start tag:
 * nothing else in the file changes, not even whitespace. Throws BooksIndexError when that cannot be done
 * safely (no revisionDesc, more than one, or a result that does not read back as intended).
 */
export function setRevisionDescStatus(xml: string, status: OcrBookStatus | null, parser: DOMParser): string {
  // The id goes into the file as it is, so it must be a plain id (the pattern the config allows).
  if (status !== null && !isStatusId(status)) throw new BooksIndexError(`${JSON.stringify(status)} is not a valid status id`)
  const before = parser.parseFromString(xml, 'application/xml')
  if (before.getElementsByTagName('parsererror').length > 0) throw new BooksIndexError('the file is not well-formed XML')

  const tags = [...xml.matchAll(REVISION_DESC_START)]
  if (tags.length === 0) throw new BooksIndexError('the file has no <revisionDesc>')
  if (tags.length > 1) throw new BooksIndexError('the file has more than one <revisionDesc>')
  const tag = tags[0][0]
  const start = tags[0].index!
  const end = start + tag.length
  const headerStart = xml.indexOf('<teiHeader')
  const headerEnd = xml.indexOf('</teiHeader>')
  if (headerStart < 0 || headerEnd < 0 || start < headerStart || end > headerEnd) {
    throw new BooksIndexError('<revisionDesc> is not inside <teiHeader>')
  }

  const attrs = [...tag.matchAll(STATUS_ATTR)]
  if (attrs.length > 1) throw new BooksIndexError('<revisionDesc> has more than one status')
  let next: string
  if (attrs.length === 1) {
    const a = attrs[0]
    const replacement = status ? ` status="${status}"` : ''
    next = tag.slice(0, a.index!) + replacement + tag.slice(a.index! + a[0].length)
  } else if (status) {
    next = `<revisionDesc status="${status}"` + tag.slice('<revisionDesc'.length)
  } else {
    next = tag
  }
  if (next === tag) return xml
  const out = xml.slice(0, start) + next + xml.slice(end)

  // The check: same text outside the tag, well-formed, one revisionDesc, and it reads back as the new status.
  if (!out.startsWith(xml.slice(0, start)) || !out.endsWith(xml.slice(end))) throw new BooksIndexError('the edit changed more than the start tag')
  const after = parser.parseFromString(out, 'application/xml')
  if (after.getElementsByTagName('parsererror').length > 0) throw new BooksIndexError('the edited file is not well-formed XML')
  const revs = after.getElementsByTagNameNS(TEI_NS, 'revisionDesc')
  if (revs.length !== 1 || revs[0].parentElement?.localName !== 'teiHeader') {
    throw new BooksIndexError('the edited file does not have exactly one revisionDesc in teiHeader')
  }
  if (revs[0].getAttribute('status') !== status) throw new BooksIndexError('the edited file does not read back with the new status')
  return out
}

/** The index entry for a book file, as the index script would write it (without "updated"). */
export function bookIndexEntry(file: string, xml: string, parser: DOMParser): BooksIndexEntry {
  const s = summarizeBookTei(xml, parser)
  const entry: BooksIndexEntry = { file, title: s.title, pages: s.pages }
  if (s.manifest) entry.manifest = s.manifest
  if (s.status) entry.status = s.status
  if (s.statusChange) {
    const by = s.statusChange.by ?? s.statusChange.who
    if (by) entry.statusBy = by
    entry.statusAt = s.statusChange.when
  }
  if (s.statusChanges) {
    const stages = latestChangePerStatus(s.statusChanges)
    if (Object.keys(stages).length) entry.stages = stages
  }
  const assignee = s.assignmentChanges ? currentAssignee(s.assignmentChanges) : undefined
  if (assignee) entry.assignee = assignee
  if (s.canvas) {
    // Some canvases have their own values (Stage 5b): the book's assignee is the one all canvases share, if any.
    delete entry.assignee
    if (s.canvas.assignee) entry.assignee = s.canvas.assignee
    if (s.canvas.assignees?.length) entry.assignees = s.canvas.assignees
    const counts = Object.fromEntries(Object.entries(s.canvas.statusCounts).filter(([, n]) => n > 0))
    entry.statusCounts = counts
    if (s.canvas.statusUnset) entry.statusUnset = s.canvas.statusUnset
  }
  return entry
}

// The OCR editor keeps the teiHeader as parsed by xml2js (`explicitArray: false`) and writes it back on save.
// These two read and set the status there, so a later text save keeps the status that was committed.
type XmlNode = Record<string, unknown>

/** `revisionDesc/@status` from an xml2js teiHeader; null when not set. Any value is returned, also one not in the list. */
export function headerBookStatus(header: unknown): OcrBookStatus | null {
  const rev = (header as XmlNode | undefined)?.revisionDesc
  if (!rev || typeof rev !== 'object' || Array.isArray(rev)) return null
  const status = ((rev as XmlNode).$ as XmlNode | undefined)?.status
  return typeof status === 'string' ? (statusValue(status) ?? null) : null
}

/** The latest status change (`change[@type="status"]`) in an xml2js teiHeader, or null. */
export function headerBookStatusChange(header: unknown): StatusChange | null {
  return headerStatusChange((header as XmlNode | undefined)?.revisionDesc)
}

/** Every status change in an xml2js teiHeader, newest first. */
export function headerBookStatusChanges(header: unknown): StatusChange[] {
  return headerStatusChanges((header as XmlNode | undefined)?.revisionDesc)
}

/** Every assignment change in an xml2js teiHeader, newest first. */
export function headerBookAssignmentChanges(header: unknown): AssignmentChange[] {
  return headerAssignmentChanges((header as XmlNode | undefined)?.revisionDesc)
}

/**
 * The header with the assignment changes made in this session put in (`changes` newest first; added oldest first,
 * so the newest ends up first). One that is already in the header is not added twice.
 */
export function withBookAssignmentChanges<T>(header: T, changes: readonly AssignmentChange[]): T {
  if (!header || typeof header !== 'object') return header
  const h = header as XmlNode
  const rev = h.revisionDesc
  if (Array.isArray(rev)) return header
  let node: XmlNode = rev === undefined || rev === null ? {} : typeof rev === 'string' ? (rev.trim() ? { _: rev } : {}) : { ...(rev as XmlNode) }
  const has = (c: AssignmentChange) => headerAssignmentChanges(node).some((x) => x.when === c.when && x.by === c.by && x.who === c.who && x.target?.join(' ') === c.target?.join(' ') && JSON.stringify(x.assignee) === JSON.stringify(c.assignee))
  for (const c of [...changes].reverse()) if (!has(c)) node = withHeaderAssignmentChange(node, c)
  return { ...h, revisionDesc: Object.keys(node).length ? node : '' } as T
}

/**
 * A copy of an xml2js teiHeader with `revisionDesc/@status` set (null removes it) and, when given, the status
 * record put in. Other parts are shared.
 */
export function withHeaderBookStatus<T>(header: T, status: OcrBookStatus | null | undefined, change?: StatusChange): T {
  if (!header || typeof header !== 'object') return header
  const h = header as XmlNode
  const rev = h.revisionDesc
  if (Array.isArray(rev)) return header // several revisionDesc: not TEI; leave as read
  let node: XmlNode
  if (rev === undefined || rev === null) {
    if (!status && !change) return header
    node = {}
  } else if (typeof rev === 'string') {
    node = rev.trim() ? { _: rev } : {}
  } else {
    node = { ...(rev as XmlNode) }
  }
  // `undefined` leaves `@status` as it is (a change about some canvases does not touch it).
  if (status !== undefined) {
    const attrs = { ...((node.$ as XmlNode | undefined) ?? {}) }
    if (status) attrs.status = status
    else delete attrs.status
    if (Object.keys(attrs).length) node.$ = attrs
    else delete node.$
  }
  if (change) node = withHeaderStatusChange(node, change)
  return { ...h, revisionDesc: Object.keys(node).length ? node : '' } as T
}

/**
 * The header with `status` set and the status changes made in this session put in (`changes` newest first;
 * they are added oldest first, so the newest ends up first). Earlier changes in the header are kept,
 * and one that is already there is not added again.
 */
export function withBookStatusChanges<T>(header: T, status: OcrBookStatus | null | undefined, changes: readonly StatusChange[]): T {
  let out = withHeaderBookStatus(header, status)
  // A change already in the header (the file was read again after a save) is not added twice.
  const has = (c: StatusChange) => headerBookStatusChanges(out).some((h) => h.when === c.when && h.status === c.status && h.by === c.by && h.who === c.who && h.target?.join(' ') === c.target?.join(' '))
  for (const c of [...changes].reverse()) if (!has(c)) out = withHeaderBookStatus(out, status, c)
  return out
}

// Pure logic for Issue #18 (C-8):
//   - Adjacent book navigation (prev / next book in natural shelf-number order)
//   - Bulk XML upload planning with mandatory overwrite confirmation metadata
//   - Bulk XML download selection and archive filename validation
//
// This module has no UI or network dependencies so it can be unit-tested
// directly and wired into the editor / book list screens once their UI settles.

import { bookFilePath, compareBookNames } from './ocr-books.ts'

const TEI_NS = 'http://www.tei-c.org/ns/1.0'
// ASCII control characters (0x00–0x1F, 0x7F)
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

/** Remove leading/trailing slashes and collapse empty segments for a repo dir. */
function normalizeDir(dir: string): string {
  return dir.trim().replace(/^\/+|\/+$/g, '')
}

function hasUnsafePathSegment(path: string): boolean {
  if (!path || path.trim() !== path) return true
  if (CONTROL_CHARS.test(path)) return true
  if (path.includes('\\')) return true
  if (path.startsWith('/') || path.endsWith('/')) return true
  if (path.includes('//')) return true
  const segments = path.split('/')
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.includes('..')) return true
    if (seg.startsWith('.')) return true
  }
  return false
}

/** Validate a bare XML filename (no directories, no traversal, ends with `.xml`). */
export function validateXmlFilename(
  filename: string,
): { ok: true; bookName: string } | { ok: false; reason: 'unsafe-filename' | 'not-xml-extension' } {
  if (!filename || filename.trim() !== filename) {
    return { ok: false, reason: 'unsafe-filename' }
  }
  if (CONTROL_CHARS.test(filename) || filename.includes('/') || filename.includes('\\')) {
    return { ok: false, reason: 'unsafe-filename' }
  }
  if (filename === '.' || filename === '..' || filename.includes('..') || filename.startsWith('.')) {
    return { ok: false, reason: 'unsafe-filename' }
  }
  if (!filename.endsWith('.xml')) {
    return { ok: false, reason: 'not-xml-extension' }
  }
  const bookName = filename.slice(0, -4)
  if (!bookName) {
    return { ok: false, reason: 'unsafe-filename' }
  }
  return { ok: true, bookName }
}

// ---------------------------------------------------------------- Adjacent books

export interface AdjacentBooks {
  prev: string | null
  next: string | null
  /** 0-based index of `currentPath` in the sorted unique list, or -1 if absent. */
  index: number
  /** Total number of unique books. */
  total: number
}

function splitDirAndStem(path: string): [string, string] {
  const slash = path.lastIndexOf('/')
  const dir = slash < 0 ? '' : path.slice(0, slash)
  const base = slash < 0 ? path : path.slice(slash + 1)
  const stem = base.endsWith('.xml') ? base.slice(0, -4) : base
  return [dir, stem]
}

/**
 * Compare two repository book paths in the same natural order as `books-index.json`
 * (`compareBookNames` on the book name without `.xml`, so `054-05.xml` precedes `054-05_1_.xml`).
 */
export function compareBookPaths(a: string, b: string): number {
  const [dirA, stemA] = splitDirAndStem(a)
  const [dirB, stemB] = splitDirAndStem(b)
  if (dirA !== dirB) {
    const dirCmp = compareBookNames(dirA, dirB)
    if (dirCmp !== 0) return dirCmp
  }
  const stemCmp = compareBookNames(stemA, stemB)
  if (stemCmp !== 0) return stemCmp
  return compareBookNames(a, b)
}

/** Deduplicate and sort book paths in natural shelf-number order (`017-01` < `017-02` < `017-10`). */
export function sortBookPaths(bookPaths: readonly string[]): string[] {
  const unique = Array.from(new Set(bookPaths))
  unique.sort(compareBookPaths)
  return unique
}

/**
 * Find the previous and next books relative to `currentPath` after sorting
 * `bookPaths` in natural shelf-number order.
 */
export function findAdjacentBooks(bookPaths: readonly string[], currentPath: string): AdjacentBooks {
  const sorted = sortBookPaths(bookPaths)
  const index = sorted.indexOf(currentPath)
  if (index < 0) {
    return { prev: null, next: null, index: -1, total: sorted.length }
  }
  return {
    prev: index > 0 ? sorted[index - 1] : null,
    next: index + 1 < sorted.length ? sorted[index + 1] : null,
    index,
    total: sorted.length,
  }
}

// ---------------------------------------------------------------- Bulk upload

export interface IncomingXmlFile {
  filename: string
  content: string
}

export type BulkUploadAction = 'create' | 'overwrite' | 'unchanged' | 'invalid'

export type BulkUploadInvalidReason =
  | 'unsafe-filename'
  | 'not-xml-extension'
  | 'duplicate-filename'
  | 'empty-content'
  | 'invalid-xml'
  | 'not-tei'

export interface LineDiffEstimate {
  existingLines: number
  incomingLines: number
  /** `incomingLines - existingLines`. */
  lineDelta: number
  /** Approximate number of changed (added/removed/modified) lines. */
  changedLines: number
}

export interface BulkUploadItem {
  filename: string
  /** Target repository path (`dir/filename`), or null when the filename/dir is unsafe. */
  path: string | null
  action: BulkUploadAction
  /** Present when `action === 'overwrite'`. */
  diff?: LineDiffEstimate
  /** Present when `action === 'invalid'`. */
  reason?: BulkUploadInvalidReason
  /** Human-readable detail when `action === 'invalid'`. */
  detail?: string
}

export interface BulkUploadPlan {
  items: BulkUploadItem[]
  creates: BulkUploadItem[]
  overwrites: BulkUploadItem[]
  unchanged: BulkUploadItem[]
  invalid: BulkUploadItem[]
  /** True when at least one file would overwrite an existing file with different content. */
  requiresOverwriteConfirm: boolean
  /** Number of files that will be written (`creates.length + overwrites.length`). */
  writableCount: number
}

export interface PlanBulkUploadOptions {
  /** Custom DOMParser for XML well-formedness checks (defaults to global `DOMParser`). */
  parser?: DOMParser
  /** When true, also require the root element to be `<TEI xmlns="http://www.tei-c.org/ns/1.0">`. */
  requireTei?: boolean
}

function splitLines(text: string): string[] {
  if (text === '') return []
  return text.split(/\r\n|\r|\n/)
}

/**
 * Estimate line-level changes between two differing texts in O(N) time by
 * trimming matching prefix and suffix lines.
 */
export function estimateLineDiff(existingContent: string, incomingContent: string): LineDiffEstimate {
  const oldLines = splitLines(existingContent)
  const newLines = splitLines(incomingContent)
  let prefix = 0
  const minLen = Math.min(oldLines.length, newLines.length)
  while (prefix < minLen && oldLines[prefix] === newLines[prefix]) {
    prefix++
  }
  let suffix = 0
  while (
    suffix < minLen - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++
  }
  const oldMid = oldLines.length - prefix - suffix
  const newMid = newLines.length - prefix - suffix
  const changedLines = Math.max(oldMid, newMid)
  return {
    existingLines: oldLines.length,
    incomingLines: newLines.length,
    lineDelta: newLines.length - oldLines.length,
    changedLines: changedLines === 0 && existingContent !== incomingContent ? 1 : changedLines,
  }
}

function checkXmlWellFormed(
  xml: string,
  parser: DOMParser,
  requireTei: boolean,
): { ok: true } | { ok: false; reason: 'empty-content' | 'invalid-xml' | 'not-tei'; detail: string } {
  if (xml.trim() === '') {
    return { ok: false, reason: 'empty-content', detail: 'XML content is empty' }
  }
  const doc = parser.parseFromString(xml, 'application/xml')
  const parserError =
    doc.getElementsByTagName('parsererror')[0] ??
    doc.getElementsByTagNameNS('*', 'parsererror')[0]
  if (parserError) {
    const msg = (parserError.textContent ?? '').replace(/\s+/g, ' ').trim()
    return { ok: false, reason: 'invalid-xml', detail: msg || 'XML syntax error' }
  }
  const root = doc.documentElement
  if (!root) {
    return { ok: false, reason: 'invalid-xml', detail: 'XML document has no root element' }
  }
  if (requireTei && (root.localName !== 'TEI' || root.namespaceURI !== TEI_NS)) {
    return { ok: false, reason: 'not-tei', detail: 'Root element is not TEI in the TEI namespace' }
  }
  return { ok: true }
}

/**
 * Classify incoming XML files against the repository's existing files so the UI
 * can show a preview and require explicit confirmation before overwriting.
 */
export function planBulkUpload(
  incoming: readonly IncomingXmlFile[],
  existing: ReadonlyMap<string, string>,
  targetDir: string,
  options: PlanBulkUploadOptions = {},
): BulkUploadPlan {
  const normalizedDir = normalizeDir(targetDir)
  const dirUnsafe = normalizedDir !== '' && hasUnsafePathSegment(normalizedDir)
  const parser = options.parser ?? new DOMParser()
  const requireTei = options.requireTei ?? false

  const items: BulkUploadItem[] = []
  const creates: BulkUploadItem[] = []
  const overwrites: BulkUploadItem[] = []
  const unchanged: BulkUploadItem[] = []
  const invalid: BulkUploadItem[] = []
  const seenFilenames = new Set<string>()

  for (const file of incoming) {
    if (dirUnsafe) {
      const item: BulkUploadItem = {
        filename: file.filename,
        path: null,
        action: 'invalid',
        reason: 'unsafe-filename',
        detail: `Target directory "${targetDir}" is not safe`,
      }
      items.push(item)
      invalid.push(item)
      continue
    }

    const nameCheck = validateXmlFilename(file.filename)
    if (!nameCheck.ok) {
      const item: BulkUploadItem = {
        filename: file.filename,
        path: null,
        action: 'invalid',
        reason: nameCheck.reason,
        detail:
          nameCheck.reason === 'not-xml-extension'
            ? `"${file.filename}" does not end with .xml`
            : `"${file.filename}" is not a safe filename`,
      }
      items.push(item)
      invalid.push(item)
      continue
    }

    const targetPath = bookFilePath(normalizedDir, file.filename)

    if (seenFilenames.has(file.filename)) {
      const item: BulkUploadItem = {
        filename: file.filename,
        path: targetPath,
        action: 'invalid',
        reason: 'duplicate-filename',
        detail: `Duplicate file "${file.filename}" in upload batch`,
      }
      items.push(item)
      invalid.push(item)
      continue
    }
    seenFilenames.add(file.filename)

    const xmlCheck = checkXmlWellFormed(file.content, parser, requireTei)
    if (!xmlCheck.ok) {
      const item: BulkUploadItem = {
        filename: file.filename,
        path: targetPath,
        action: 'invalid',
        reason: xmlCheck.reason,
        detail: xmlCheck.detail,
      }
      items.push(item)
      invalid.push(item)
      continue
    }

    const prevContent = existing.get(targetPath)
    if (prevContent === undefined) {
      const item: BulkUploadItem = {
        filename: file.filename,
        path: targetPath,
        action: 'create',
      }
      items.push(item)
      creates.push(item)
    } else if (prevContent === file.content) {
      const item: BulkUploadItem = {
        filename: file.filename,
        path: targetPath,
        action: 'unchanged',
      }
      items.push(item)
      unchanged.push(item)
    } else {
      const item: BulkUploadItem = {
        filename: file.filename,
        path: targetPath,
        action: 'overwrite',
        diff: estimateLineDiff(prevContent, file.content),
      }
      items.push(item)
      overwrites.push(item)
    }
  }

  return {
    items,
    creates,
    overwrites,
    unchanged,
    invalid,
    requiresOverwriteConfirm: overwrites.length > 0,
    writableCount: creates.length + overwrites.length,
  }
}

export interface PlannedCommitFile {
  path: string
  content: string
}

/**
 * Turn a `BulkUploadPlan` into the `{ path, content }` list ready for
 * `commitFiles` (lib/github-commit.ts). Overwrites are included only when
 * `allowOverwrite` is explicitly true.
 */
export function buildBulkUploadFiles(
  plan: BulkUploadPlan,
  incoming: readonly IncomingXmlFile[],
  options: { allowOverwrite: boolean },
): PlannedCommitFile[] {
  const byFilename = new Map<string, string>()
  for (const f of incoming) {
    if (!byFilename.has(f.filename)) byFilename.set(f.filename, f.content)
  }
  const files: PlannedCommitFile[] = []
  for (const item of plan.items) {
    if (item.path === null) continue
    if (item.action === 'create' || (item.action === 'overwrite' && options.allowOverwrite)) {
      const content = byFilename.get(item.filename)
      if (content !== undefined) {
        files.push({ path: item.path, content })
      }
    }
  }
  return files
}

// ---------------------------------------------------------------- Bulk download

export interface DownloadBookTarget {
  /** Repository path to read from GitHub. */
  path: string
  /** Safe filename (or relative path when basenames collide) inside a ZIP archive. */
  archiveName: string
  /** Book name without `.xml`. */
  bookName: string
}

export interface RejectedDownloadCandidate {
  path: string
  reason: 'unsafe-path' | 'not-xml-extension' | 'outside-dir'
}

export interface DownloadSelection {
  /** Validated targets in natural shelf-number order. */
  targets: DownloadBookTarget[]
  /** Candidates excluded due to unsafe paths, non-XML extensions, or directory mismatch. */
  rejected: RejectedDownloadCandidate[]
  /** Paths requested via `selected` that were not present among valid candidates. */
  missing: string[]
}

export interface SelectBooksForDownloadOptions {
  /** Restrict to these paths. Omit to select all valid candidates. */
  selected?: readonly string[] | ReadonlySet<string>
  /** When set, only accept XML files directly inside this directory. */
  dir?: string
}

/**
 * Validate and select book XML files for bulk download (ZIP or batch fetch).
 * Rejects unsafe paths and non-XML files, sorts targets in natural order, and
 * resolves archive filenames without collisions.
 */
export function selectBooksForDownload(
  candidates: readonly string[],
  options: SelectBooksForDownloadOptions = {},
): DownloadSelection {
  const hasDirFilter = options.dir !== undefined
  const normalizedDir = hasDirFilter ? normalizeDir(options.dir ?? '') : ''
  const selectedSet =
    options.selected === undefined
      ? null
      : options.selected instanceof Set
        ? options.selected
        : new Set(options.selected)

  const seen = new Set<string>()
  const validPaths: string[] = []
  const rejected: RejectedDownloadCandidate[] = []

  for (const rawPath of candidates) {
    if (seen.has(rawPath)) continue
    seen.add(rawPath)

    if (hasUnsafePathSegment(rawPath)) {
      rejected.push({ path: rawPath, reason: 'unsafe-path' })
      continue
    }

    const slash = rawPath.lastIndexOf('/')
    const parent = slash < 0 ? '' : rawPath.slice(0, slash)
    const basename = slash < 0 ? rawPath : rawPath.slice(slash + 1)

    const nameCheck = validateXmlFilename(basename)
    if (!nameCheck.ok) {
      rejected.push({
        path: rawPath,
        reason: nameCheck.reason === 'not-xml-extension' ? 'not-xml-extension' : 'unsafe-path',
      })
      continue
    }

    if (hasDirFilter && parent !== normalizedDir) {
      rejected.push({ path: rawPath, reason: 'outside-dir' })
      continue
    }

    validPaths.push(rawPath)
  }

  const validSet = new Set(validPaths)
  const chosenPaths =
    selectedSet === null
      ? validPaths
      : validPaths.filter((p) => selectedSet.has(p))

  const missing: string[] = []
  if (selectedSet !== null) {
    for (const req of selectedSet) {
      if (!validSet.has(req)) missing.push(req)
    }
    missing.sort(compareBookPaths)
  }

  chosenPaths.sort(compareBookPaths)

  // Count basename occurrences so colliding basenames across directories fall back to full repo paths.
  const basenameCounts = new Map<string, number>()
  for (const p of chosenPaths) {
    const base = p.slice(p.lastIndexOf('/') + 1)
    basenameCounts.set(base, (basenameCounts.get(base) ?? 0) + 1)
  }

  const targets: DownloadBookTarget[] = chosenPaths.map((p) => {
    const base = p.slice(p.lastIndexOf('/') + 1)
    const bookName = base.slice(0, -4)
    const archiveName = (basenameCounts.get(base) ?? 0) > 1 ? p : base
    return { path: p, archiveName, bookName }
  })

  return { targets, rejected, missing }
}

/** Suggested ZIP archive filename for a bulk XML download, e.g. `toyo_urenja_tei-xml-20261229.zip`. */
export function bulkDownloadZipName(repo: string, now: Date = new Date()): string {
  const safeRepo = repo.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'books'
  const p = (n: number) => String(n).padStart(2, '0')
  return `${safeRepo}-xml-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}.zip`
}

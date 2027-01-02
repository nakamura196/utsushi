// Which book comes before and after the open one (components/editor/BookNeighbours.tsx), and which files go into
// a download of several books (lib/books-download.ts). No UI and no network here.

import { compareBookNames } from './ocr-books.ts'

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

/** Suggested ZIP archive filename for a bulk XML download, e.g. `toyo_urenja_tei-xml-20261229_140717.zip`. */
export function bulkDownloadZipName(repo: string, now: Date = new Date()): string {
  const safeRepo = repo.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'books'
  const p = (n: number) => String(n).padStart(2, '0')
  return `${safeRepo}-xml-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.zip`
}

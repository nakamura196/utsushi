// Which editor a repository uses (docs/plans/editor-modes.md, Stage 1).
//
// A repository, or a folder in it, declares its mode in `.tei-editor.json`:
//   { "mode": "genetic", "profile": "ge-v1" }
// The nearest file wins: from the opened file's folder up to the root (docs/plans/editor-modes.md,
// "Per-folder configuration"). No file at all means the OCR-correction mode, so existing repositories
// need no change.
//
// A file that is present but cannot be read or understood is an error, not a
// fall back to OCR: opening genetic-edition TEI in the OCR editor and saving it
// would drop the markup the OCR editor does not know about.

import { fetchGitHubAPI } from '@/lib/github-fetch'
import { base64ToUtf8 } from '@/lib/base64'
import { DEFAULT_STATUSES, STATUS_ID_PATTERN, type WorkflowStatus } from '@/lib/workflow-statuses'

export const MODE_CONFIG_PATH = '.tei-editor.json'

export const EDITOR_MODES = ['ocr', 'genetic'] as const
export type EditorMode = (typeof EDITOR_MODES)[number]

/**
 * How a repository is organised into books, for the book list (`/books`).
 * - folder-per-book: `<book>/book.json` + one TEI file per page (genetic repositories).
 * - file-per-book: one TEI file per book in `dir`, listed from the index file `index` (docs/plans/ocr-books.md).
 */
export type BooksLayout = 'folder-per-book' | 'file-per-book'

export type BooksConfig =
  | {
      layout: 'folder-per-book'
      /** Folder whose subfolders are the books (the folder holding the config). "" = repository root. */
      root: string
    }
  | {
      layout: 'file-per-book'
      /** Folder holding the book files, listed without recursion. A repository path; "" = repository root. */
      dir: string
      /** Index file at this repository path, built by scripts/books-index.ts. */
      index: string
    }

export const DEFAULT_BOOKS_INDEX = 'books-index.json'

export interface EditorModeConfig {
  mode: EditorMode
  /** TEI profile the mode works with, e.g. "ge-v1". */
  profile?: string
  /** Book list settings, as written in the file. Use `booksConfigOf` for the effective value. */
  books?: BooksConfig
  /** Status list, as written in the file. Use `workflowStatusesOf` for the effective value. */
  statuses?: WorkflowStatus[]
  /** `"assignment": true`: books can be assigned to someone (docs/plans/workflow-status.md (c)). Absent = off. */
  assignment?: boolean
  /** Where the mode came from: the repository's file, or the default (no file). */
  source: 'file' | 'default'
  /** Folder holding the file that decided the mode; "" = repository root (also for the default). */
  base: string
}

export const DEFAULT_MODE_CONFIG: EditorModeConfig = { mode: 'ocr', source: 'default', base: '' }

/** "a/b" + "c" -> "a/b/c"; empty parts are dropped. */
export function joinRepoPath(...parts: string[]): string {
  return parts.filter((p) => p !== '').join('/')
}

/** The folder of a repository file path: "a/b/c.xml" -> "a/b", "c.xml" -> "". */
export function folderOf(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash < 0 ? '' : path.slice(0, slash)
}

/** The folders to look in, nearest first: "a/b" -> ["a/b", "a", ""]. */
export function foldersUpFrom(folder: string): string[] {
  const segs = folder.split('/').filter((x) => x !== '')
  const out: string[] = []
  for (let n = segs.length; n >= 0; n--) out.push(segs.slice(0, n).join('/'))
  return out
}

/** Path of the config file in a folder. */
export function configPathIn(folder: string): string {
  return joinRepoPath(folder, MODE_CONFIG_PATH)
}

export type ModeConfigErrorCode = 'invalid-json' | 'invalid-config' | 'unknown-mode' | 'fetch-failed'

export class ModeConfigError extends Error {
  constructor(
    readonly code: ModeConfigErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'ModeConfigError'
  }
}

function isEditorMode(value: unknown): value is EditorMode {
  return typeof value === 'string' && (EDITOR_MODES as readonly string[]).includes(value)
}

/** A relative path inside the repository: no leading "/", no "..", no empty segments. "" is allowed when `allowEmpty`. */
function isRepoPath(value: unknown, allowEmpty: boolean): value is string {
  if (typeof value !== 'string') return false
  if (value === '') return allowEmpty
  if (value.startsWith('/') || value.endsWith('/') || value.includes('\\')) return false
  return value.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..')
}

function parseBooksConfig(value: unknown, mode: EditorMode, base: string): BooksConfig {
  const bad = (why: string) => new ModeConfigError('invalid-config', `"books" in ${MODE_CONFIG_PATH} ${why}`)
  let layout: unknown
  let obj: Record<string, unknown> = {}
  if (value === true) {
    layout = 'folder-per-book'
  } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    obj = value as Record<string, unknown>
    layout = obj.layout ?? 'folder-per-book'
  } else {
    throw bad('must be true or an object')
  }
  if (layout === 'folder-per-book') {
    // The folder-per-book view writes book.json and page files; only the genetic editor reads that layout.
    if (mode !== 'genetic') throw bad('with layout "folder-per-book" needs "mode": "genetic"')
    return { layout, root: base }
  }
  if (layout === 'file-per-book') {
    // The genetic editor works on one file per page, so it cannot open a whole book file.
    if (mode !== 'ocr') throw bad('with layout "file-per-book" needs "mode": "ocr"')
    const dir = obj.dir ?? ''
    const index = obj.index ?? DEFAULT_BOOKS_INDEX
    if (!isRepoPath(dir, true)) throw bad('has a "dir" that is not a relative folder path')
    if (!isRepoPath(index, false)) throw bad('has an "index" that is not a relative file path')
    // Relative to the folder holding the config; kept as repository paths.
    return { layout, dir: joinRepoPath(base, dir), index: joinRepoPath(base, index) }
  }
  throw bad(`has an unknown layout: ${JSON.stringify(layout)}`)
}

/**
 * The book list settings in effect: genetic repositories always have the folder-per-book list;
 * OCR repositories have one only when `.tei-editor.json` asks for it. `null` = no book list.
 */
export function booksConfigOf(config: EditorModeConfig): BooksConfig | null {
  if (config.books) return config.books
  if (config.mode === 'genetic') return { layout: 'folder-per-book', root: config.base }
  return null
}

function parseStatuses(value: unknown): WorkflowStatus[] {
  const bad = (why: string) => new ModeConfigError('invalid-config', `"statuses" in ${MODE_CONFIG_PATH} ${why}`)
  if (!Array.isArray(value) || value.length === 0) throw bad('must be a list with at least one status')
  const seen = new Set<string>()
  let credits = 0
  const out: WorkflowStatus[] = []
  value.forEach((raw, n) => {
    const at = `has item ${n + 1} that`
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw bad(`${at} is not an object`)
    const { id, label, credit } = raw as Record<string, unknown>
    if (typeof id !== 'string' || !STATUS_ID_PATTERN.test(id)) {
      throw bad(`${at} has an "id" that is not lowercase letters, digits and hyphens starting with a letter: ${JSON.stringify(id)}`)
    }
    if (seen.has(id)) throw bad(`has the id ${JSON.stringify(id)} twice`)
    seen.add(id)
    let parsedLabel: WorkflowStatus['label']
    if (typeof label === 'string' && label.trim() !== '') {
      parsedLabel = label
    } else if (typeof label === 'object' && label !== null && !Array.isArray(label)) {
      const { ja, en, ...rest } = label as Record<string, unknown>
      const ok = (v: unknown) => v === undefined || (typeof v === 'string' && v.trim() !== '')
      if (Object.keys(rest).length > 0 || !ok(ja) || !ok(en) || (ja === undefined && en === undefined)) {
        throw bad(`${at} has a "label" that is not a string or an object with "ja" and/or "en" strings (status ${JSON.stringify(id)})`)
      }
      parsedLabel = { ...(ja !== undefined ? { ja: ja as string } : {}), ...(en !== undefined ? { en: en as string } : {}) }
    } else {
      throw bad(`${at} has no "label" (status ${JSON.stringify(id)}): a string or an object with "ja" and/or "en"`)
    }
    if (credit !== undefined && typeof credit !== 'boolean') throw bad(`${at} has a "credit" that is not true or false (status ${JSON.stringify(id)})`)
    if (credit) credits++
    out.push({ id, label: parsedLabel, ...(credit ? { credit: true } : {}) })
  })
  if (credits > 1) throw bad('has "credit": true on more than one status')
  return out
}

/** The status list in effect: the one in the config, or the default three (todo, in-progress, done). */
export function workflowStatusesOf(config: Pick<EditorModeConfig, 'statuses'> | null | undefined): readonly WorkflowStatus[] {
  return config?.statuses ?? DEFAULT_STATUSES
}

/**
 * Parse the text of `.tei-editor.json`. `base` is the folder holding it ("" = root); paths in the
 * file are relative to it. Throws ModeConfigError when it is not usable.
 */
export function parseModeConfig(text: string, base = ''): EditorModeConfig {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new ModeConfigError('invalid-json', `${MODE_CONFIG_PATH} is not valid JSON`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new ModeConfigError('invalid-config', `${MODE_CONFIG_PATH} must be a JSON object`)
  }
  const { mode, profile, books, statuses, assignment } = data as Record<string, unknown>
  if (mode === undefined) {
    throw new ModeConfigError('invalid-config', `${MODE_CONFIG_PATH} has no "mode"`)
  }
  if (!isEditorMode(mode)) {
    throw new ModeConfigError('unknown-mode', `Unknown mode in ${MODE_CONFIG_PATH}: ${JSON.stringify(mode)}`)
  }
  if (profile !== undefined && typeof profile !== 'string') {
    throw new ModeConfigError('invalid-config', `"profile" in ${MODE_CONFIG_PATH} must be a string`)
  }
  const config: EditorModeConfig = { mode, source: 'file', base }
  if (profile !== undefined) config.profile = profile
  if (books !== undefined && books !== false) config.books = parseBooksConfig(books, mode, base)
  if (statuses !== undefined) config.statuses = parseStatuses(statuses)
  if (assignment !== undefined) {
    if (typeof assignment !== 'boolean') throw new ModeConfigError('invalid-config', `"assignment" in ${MODE_CONFIG_PATH} must be true or false`)
    if (assignment) config.assignment = true
  }
  return config
}

type Fetcher = (input: string) => Promise<Response>

/** The config file in one folder; null when that folder has none. */
async function fetchConfigIn(
  owner: string,
  repo: string,
  folder: string,
  fetcher: Fetcher,
  ref?: string,
): Promise<EditorModeConfig | null> {
  const path = configPathIn(folder)
  const q = new URLSearchParams({ owner, repo, path })
  if (ref) q.set('ref', ref)
  let response: Response
  try {
    response = await fetcher(`/api/github/files?${q.toString()}`)
  } catch (error) {
    throw new ModeConfigError(
      'fetch-failed',
      `Could not read ${path}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (response.status === 404) return null
  if (!response.ok) {
    throw new ModeConfigError('fetch-failed', `Could not read ${path} (HTTP ${response.status})`, response.status)
  }
  const body = await response.json().catch(() => null)
  // A directory with this name is not a config file; treat it like no file.
  if (body?.type !== 'file') return null
  const encoded = body.content?.content
  if (typeof encoded !== 'string') {
    throw new ModeConfigError('fetch-failed', `${path} came back without content`)
  }
  try {
    return parseModeConfig(base64ToUtf8(encoded), folder)
  } catch (error) {
    // Say which file is broken when it is not the root one.
    if (error instanceof ModeConfigError && folder !== '') {
      throw new ModeConfigError(error.code, `${error.message} (${path})`, error.status)
    }
    throw error
  }
}

// One answer per repository + branch + folder per page load, shared by every lookup that passes
// through that folder. GitHub owner/repo names are case-insensitive; branch names and paths are not.
const folderCache = new Map<string, Promise<EditorModeConfig | null>>()

function configIn(owner: string, repo: string, folder: string, fetcher: Fetcher, ref?: string) {
  const key = `${owner.toLowerCase()}/${repo.toLowerCase()}@${ref ?? ''}:${folder}`
  const hit = folderCache.get(key)
  if (hit) return hit
  const pending = fetchConfigIn(owner, repo, folder, fetcher, ref)
  folderCache.set(key, pending)
  // Failures are not remembered, so "retry" asks GitHub again.
  pending.catch(() => folderCache.delete(key))
  return pending
}

/**
 * The mode in effect for `folder` (default: the repository root) on the given branch (or the default
 * branch): the nearest `.tei-editor.json` from `folder` up to the root, or the OCR default.
 * Lookups are cached per folder for the page load.
 */
export async function fetchModeConfig(
  owner: string,
  repo: string,
  fetcher: Fetcher = fetchGitHubAPI,
  ref?: string,
  folder = '',
): Promise<EditorModeConfig> {
  for (const f of foldersUpFrom(folder)) {
    const found = await configIn(owner, repo, f, fetcher, ref)
    if (found) return found
  }
  return DEFAULT_MODE_CONFIG
}

/** The name the pages use for fetchModeConfig. */
export const resolveEditorMode = fetchModeConfig

export function clearEditorModeCache(): void {
  folderCache.clear()
}

// Which editor a repository uses (docs/plans/editor-modes.md, Stage 1).
//
// A repository declares its mode in `.tei-editor.json` at its root:
//   { "mode": "genetic", "profile": "ge-v1" }
// No file means the OCR-correction mode, so existing repositories need no change.
//
// A file that is present but cannot be read or understood is an error, not a
// fall back to OCR: opening genetic-edition TEI in the OCR editor and saving it
// would drop the markup the OCR editor does not know about.

import { fetchGitHubAPI } from '@/lib/github-fetch'
import { base64ToUtf8 } from '@/lib/base64'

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
  | { layout: 'folder-per-book' }
  | {
      layout: 'file-per-book'
      /** Folder holding the book files, listed without recursion. "" = repository root. */
      dir: string
      /** Index file at this path, built by scripts/books-index.ts. */
      index: string
    }

export const DEFAULT_BOOKS_INDEX = 'books-index.json'

export interface EditorModeConfig {
  mode: EditorMode
  /** TEI profile the mode works with, e.g. "ge-v1". */
  profile?: string
  /** Book list settings, as written in the file. Use `booksConfigOf` for the effective value. */
  books?: BooksConfig
  /** Where the mode came from: the repository's file, or the default (no file). */
  source: 'file' | 'default'
}

export const DEFAULT_MODE_CONFIG: EditorModeConfig = { mode: 'ocr', source: 'default' }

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

function parseBooksConfig(value: unknown, mode: EditorMode): BooksConfig {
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
    return { layout }
  }
  if (layout === 'file-per-book') {
    // The genetic editor works on one file per page, so it cannot open a whole book file.
    if (mode !== 'ocr') throw bad('with layout "file-per-book" needs "mode": "ocr"')
    const dir = obj.dir ?? ''
    const index = obj.index ?? DEFAULT_BOOKS_INDEX
    if (!isRepoPath(dir, true)) throw bad('has a "dir" that is not a relative folder path')
    if (!isRepoPath(index, false)) throw bad('has an "index" that is not a relative file path')
    return { layout, dir, index }
  }
  throw bad(`has an unknown layout: ${JSON.stringify(layout)}`)
}

/**
 * The book list settings in effect: genetic repositories always have the folder-per-book list;
 * OCR repositories have one only when `.tei-editor.json` asks for it. `null` = no book list.
 */
export function booksConfigOf(config: EditorModeConfig): BooksConfig | null {
  if (config.books) return config.books
  if (config.mode === 'genetic') return { layout: 'folder-per-book' }
  return null
}

/** Parse the text of `.tei-editor.json`. Throws ModeConfigError when it is not usable. */
export function parseModeConfig(text: string): EditorModeConfig {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new ModeConfigError('invalid-json', `${MODE_CONFIG_PATH} is not valid JSON`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new ModeConfigError('invalid-config', `${MODE_CONFIG_PATH} must be a JSON object`)
  }
  const { mode, profile, books } = data as Record<string, unknown>
  if (mode === undefined) {
    throw new ModeConfigError('invalid-config', `${MODE_CONFIG_PATH} has no "mode"`)
  }
  if (!isEditorMode(mode)) {
    throw new ModeConfigError('unknown-mode', `Unknown mode in ${MODE_CONFIG_PATH}: ${JSON.stringify(mode)}`)
  }
  if (profile !== undefined && typeof profile !== 'string') {
    throw new ModeConfigError('invalid-config', `"profile" in ${MODE_CONFIG_PATH} must be a string`)
  }
  const config: EditorModeConfig = { mode, source: 'file' }
  if (profile !== undefined) config.profile = profile
  if (books !== undefined && books !== false) config.books = parseBooksConfig(books, mode)
  return config
}

type Fetcher = (input: string) => Promise<Response>

/** Read `.tei-editor.json` from the repository's given branch (or default branch when omitted). */
export async function fetchModeConfig(
  owner: string,
  repo: string,
  fetcher: Fetcher = fetchGitHubAPI,
  ref?: string,
): Promise<EditorModeConfig> {
  const q = new URLSearchParams({ owner, repo, path: MODE_CONFIG_PATH })
  if (ref) q.set('ref', ref)
  let response: Response
  try {
    response = await fetcher(`/api/github/files?${q.toString()}`)
  } catch (error) {
    throw new ModeConfigError(
      'fetch-failed',
      `Could not read ${MODE_CONFIG_PATH}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (response.status === 404) return DEFAULT_MODE_CONFIG
  if (!response.ok) {
    throw new ModeConfigError('fetch-failed', `Could not read ${MODE_CONFIG_PATH} (HTTP ${response.status})`, response.status)
  }
  const body = await response.json().catch(() => null)
  // A directory with this name is not a config file; treat it like no file.
  if (body?.type !== 'file') return DEFAULT_MODE_CONFIG
  const encoded = body.content?.content
  if (typeof encoded !== 'string') {
    throw new ModeConfigError('fetch-failed', `${MODE_CONFIG_PATH} came back without content`)
  }
  return parseModeConfig(base64ToUtf8(encoded))
}

// One lookup per repository + branch per page load. GitHub owner/repo names are
// case-insensitive, while branch names are case-sensitive.
const cache = new Map<string, Promise<EditorModeConfig>>()

export function resolveEditorMode(
  owner: string,
  repo: string,
  fetcher: Fetcher = fetchGitHubAPI,
  ref?: string,
): Promise<EditorModeConfig> {
  const key = `${owner.toLowerCase()}/${repo.toLowerCase()}@${ref ?? ''}`
  const hit = cache.get(key)
  if (hit) return hit
  const pending = fetchModeConfig(owner, repo, fetcher, ref)
  cache.set(key, pending)
  // Failures are not remembered, so "retry" asks GitHub again.
  pending.catch(() => cache.delete(key))
  return pending
}

export function clearEditorModeCache(): void {
  cache.clear()
}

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

export interface EditorModeConfig {
  mode: EditorMode
  /** TEI profile the mode works with, e.g. "ge-v1". */
  profile?: string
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
  const { mode, profile } = data as Record<string, unknown>
  if (mode === undefined) {
    throw new ModeConfigError('invalid-config', `${MODE_CONFIG_PATH} has no "mode"`)
  }
  if (!isEditorMode(mode)) {
    throw new ModeConfigError('unknown-mode', `Unknown mode in ${MODE_CONFIG_PATH}: ${JSON.stringify(mode)}`)
  }
  if (profile !== undefined && typeof profile !== 'string') {
    throw new ModeConfigError('invalid-config', `"profile" in ${MODE_CONFIG_PATH} must be a string`)
  }
  return profile === undefined ? { mode, source: 'file' } : { mode, profile, source: 'file' }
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

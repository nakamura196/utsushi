// The public sample repository, one folder per editing mode (docs/plans/public-trial.md, A; the mode of
// each folder comes from its own `.tei-editor.json`, docs/plans/editor-modes.md "Per-folder configuration").
// Anyone can open it without signing in, and "Use this template" copies it to start from.

export const SAMPLE_OWNER = 'nakamura196'
export const SAMPLE_REPO = 'utsushi-samples'

export interface SampleRepo {
  /** An `id` in lib/editor-modes-catalog.ts. */
  mode: string
  owner: string
  repo: string
  /** The folder of the repository that shows this mode. */
  folder: string
  /** For a mode without a book list: the file to open first. */
  file?: string
}

export const SAMPLE_REPOS: SampleRepo[] = [
  { mode: 'ocr', owner: SAMPLE_OWNER, repo: SAMPLE_REPO, folder: 'ocr', file: 'ocr/rongo-vol1-004.xml' },
  { mode: 'books', owner: SAMPLE_OWNER, repo: SAMPLE_REPO, folder: 'books' },
  { mode: 'genetic', owner: SAMPLE_OWNER, repo: SAMPLE_REPO, folder: 'genetic' },
]

/** Where a sample opens: its first file in the editor, or the book list of its folder. */
export function sampleHref(s: SampleRepo): string {
  if (s.file) return `/editor?${new URLSearchParams({ gh_owner: s.owner, gh_repo: s.repo, gh_path: s.file }).toString()}`
  return `/books?${new URLSearchParams({ owner: s.owner, repo: s.repo, folder: s.folder }).toString()}`
}

// GitHub's rules: owner up to 39 characters of letters, digits and single hyphens; repository letters,
// digits, '.', '-' and '_'.
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/
const REPO = /^[A-Za-z0-9._-]{1,100}$/

/**
 * `owner/repo` from what a visitor typed: `owner/repo`, or a github.com URL of the repository or of
 * anything inside it. `null` when it is neither.
 */
export function parseRepoInput(input: string): { owner: string; repo: string } | null {
  let text = input.trim()
  const url = text.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/(.+)$/i)
  if (url) text = url[1]
  const [owner, rawRepo] = text.split(/[/?#]/)
  const repo = rawRepo?.replace(/\.git$/i, '')
  if (!owner || !repo || repo === '.' || repo === '..') return null
  return OWNER.test(owner) && REPO.test(repo) ? { owner, repo } : null
}

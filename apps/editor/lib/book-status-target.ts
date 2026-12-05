// Which repository a `.tei-editor.json` was read from, so the OCR editor offers the book status only for
// files in that same repository and branch (docs/plans/ocr-books.md, Stage 2).

import type { BooksConfig } from '@/lib/editor-mode'
import { bookOfPath } from '@/lib/ocr-books'
import type { WorkflowStatus } from '@/lib/workflow-statuses'

/** "owner/repo@branch", lower-cased owner and repo; "" branch = the default branch. */
export function repoKey(owner: string, repo: string, branch?: string): string {
  return `${owner.toLowerCase()}/${repo.toLowerCase()}@${branch ?? ''}`
}

/** The book list settings handed to the OCR editor, with the repository they belong to. */
export interface EditorBooks {
  repoKey: string
  config: BooksConfig | null
  /** The status list of the same `.tei-editor.json` (docs/plans/workflow-status.md); absent = the default three. */
  statuses?: readonly WorkflowStatus[]
  /** `"assignment": true` in the same `.tei-editor.json`: the assignee selector is shown. */
  assignment?: boolean
}

/** The index to update when this GitHub file's book status changes; null when the file is not such a book. */
export function bookStatusTarget(
  books: EditorBooks | undefined,
  file: { owner: string; repo: string; path: string; branch?: string } | null,
): { dir: string; index: string } | null {
  const config = books?.config
  if (!file || config?.layout !== 'file-per-book') return null
  if (repoKey(file.owner, file.repo, file.branch) !== books!.repoKey) return null
  if (!bookOfPath(config.dir, file.path)) return null
  return { dir: config.dir, index: config.index }
}

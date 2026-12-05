// The status list a repository (folder) works with (docs/plans/workflow-status.md, (a)).
//
// Set in `.tei-editor.json` under "statuses"; without it, the three statuses the editor always had.
// The ids are what is written in `revisionDesc/@status`; labels are free text per language.
//
// This module is pure and imports nothing, so the Node script (scripts/books-index.ts) can load it too.

export interface WorkflowStatus {
  /** What is written in `revisionDesc/@status`. */
  id: string
  /**
   * What people see: one string, or one per language. Absent only on the default list, whose labels are
   * the translated messages (`Books.statusTodo` etc.).
   */
  label?: string | { ja?: string; en?: string }
  /** The status whose setter is the worker (Stage 2: credit column). At most one in a list. */
  credit?: boolean
}

export const STATUS_ID_PATTERN = /^[a-z][a-z0-9-]*$/

export const DEFAULT_STATUS_IDS = ['todo', 'in-progress', 'done'] as const

export const DEFAULT_STATUSES: readonly WorkflowStatus[] = DEFAULT_STATUS_IDS.map((id) => ({ id }))

/** The message key (under `Books`) of each default status's label, so existing translations stay. */
export const DEFAULT_LABEL_KEYS: Record<string, string> = {
  todo: 'statusTodo',
  'in-progress': 'statusInProgress',
  done: 'statusDone',
}

export function isStatusId(value: unknown): value is string {
  return typeof value === 'string' && STATUS_ID_PATTERN.test(value)
}

/** The default list: the three built-in ids, no custom labels. */
export function isDefaultStatuses(list: readonly WorkflowStatus[]): boolean {
  return list.length === DEFAULT_STATUS_IDS.length && list.every((s, i) => s.id === DEFAULT_STATUS_IDS[i] && s.label === undefined)
}

/** A status value read from a file: any non-empty string is kept, so unknown values survive and show as they are. */
export function statusValue(raw: string | null | undefined): string | undefined {
  return typeof raw === 'string' && raw !== '' ? raw : undefined
}

/**
 * The label in a language: that language, else the other one, else the id. A plain string is the label
 * in every language. Entries without a label (the default list) give the id; callers use the messages.
 */
export function resolveStatusLabel(status: WorkflowStatus, locale: string): string {
  const label = status.label
  if (typeof label === 'string') return label
  if (label) {
    const [own, other] = locale === 'ja' ? [label.ja, label.en] : [label.en, label.ja]
    if (own) return own
    if (other) return other
  }
  return status.id
}

/** Position of an id in the list; -1 when it is not there. */
export function statusIndexOf(list: readonly WorkflowStatus[], id: string): number {
  return list.findIndex((s) => s.id === id)
}

/** Where a value sits in the list, for colours: first, last, in between, not set, or not in the list. */
export type StatusStage = 'first' | 'middle' | 'last' | 'unset' | 'unknown'

export function statusStageOf(list: readonly WorkflowStatus[], id: string | null | undefined): StatusStage {
  if (!id) return 'unset'
  const i = statusIndexOf(list, id)
  if (i < 0) return 'unknown'
  if (i === list.length - 1) return 'last'
  return i === 0 ? 'first' : 'middle'
}

/**
 * Among the statuses between the first and the last, the position of this one (0 for the first of them), so that
 * neighbouring stages get different colours; -1 for the first, the last, not set or not in the list.
 */
export function middleRankOf(list: readonly WorkflowStatus[], id: string | null | undefined): number {
  const i = id ? statusIndexOf(list, id) : -1
  return i > 0 && i < list.length - 1 ? i - 1 : -1
}

export interface StatusTally {
  /** Count per id of the list (all ids present, 0 when none). */
  byId: Record<string, number>
  /** No status set. */
  unset: number
  /** A status that is not in the list. */
  unknown: number
  total: number
}

/** Count values (a status id, or null/undefined/"" for not set) against a list. */
export function tallyStatuses(values: Iterable<string | null | undefined>, list: readonly WorkflowStatus[]): StatusTally {
  const byId: Record<string, number> = {}
  for (const s of list) byId[s.id] = 0
  const tally: StatusTally = { byId, unset: 0, unknown: 0, total: 0 }
  for (const v of values) {
    tally.total++
    if (!v) tally.unset++
    else if (Object.prototype.hasOwnProperty.call(byId, v)) byId[v]++
    else tally.unknown++
  }
  return tally
}

/** The last status of the list: "finished" for the percentage. */
export function finishedId(list: readonly WorkflowStatus[]): string {
  return list[list.length - 1].id
}

export function finishedCount(tally: StatusTally, list: readonly WorkflowStatus[]): number {
  return tally.byId[finishedId(list)] ?? 0
}

export function finishedPercent(tally: StatusTally, list: readonly WorkflowStatus[]): number {
  return tally.total > 0 ? Math.round((finishedCount(tally, list) / tally.total) * 100) : 0
}

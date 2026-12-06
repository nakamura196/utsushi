// The workflow of one canvas in a file-per-book (OCR) TEI file (docs/plans/workflow-status.md, Stage 5b).
//
// A canvas is a `facsimile/surface`. Its status and assignee are the latest `change` in the book's `revisionDesc`
// that names it in `@target` ("#p0012") or has no `@target` (= the whole book):
//
//   <change type="status" status="done" when="2026-12-09T00:00:00Z" who="https://github.com/b" target="#p0012 #p0013"/>
//
// A canvas without `xml:id` cannot be named: a per-canvas write to it is refused. Whole-book writes still work.
// Nothing here touches `revisionDesc/@status`, which stays the status last given to the whole book; it is also the
// status of a canvas that no change applies to (files written before Stage 5b).
//
// Pure and import-light, so the Node index script can load it (type stripping, `.ts` imports).

import {
  assertOnlyInsertedChange,
  latestApplicable,
  newStatusChange,
  readStatusChanges,
  setStatusChangeText,
  StatusChangeError,
  statusChangeXml,
  surfaceIdsOf,
  targetOf,
  type StatusChange,
} from './status-change.ts'
import {
  assertOnlyAssignmentEdit,
  assigneeText,
  newAssignmentChange,
  readAssignmentChanges,
  setAssignmentChangeText,
  type Assignee,
  type AssignmentChange,
} from './assignment-change.ts'

const TEI_NS = 'http://www.tei-c.org/ns/1.0'

export interface CanvasRow {
  /** `surface/@xml:id`; undefined = the canvas cannot be targeted. */
  id?: string
  /** 1-based position in the file. */
  index: number
  /** `surface/@n`, else the position. */
  n: string
  /** `surface/@sameAs` (the IIIF canvas), when written. */
  canvas?: string
  /** `surface/graphic/@url`, when written. */
  graphic?: string
  /** The effective status id; undefined = not set. */
  status?: string
  /** The latest status change that applies to the canvas. */
  statusChange?: StatusChange
  /** The effective assignee (login or free text); undefined = nobody. */
  assignee?: string
  assignmentChange?: AssignmentChange
  /** The later of the two changes above. */
  last?: { by?: string; at: string }
}

/** The status of a canvas: the latest applicable change, else the book's `@status` (a file with no such change). */
export function canvasStatusOf(
  changes: readonly StatusChange[],
  bookStatus: string | undefined,
  canvasId: string | undefined,
): { status?: string; change?: StatusChange } {
  const change = latestApplicable(changes, canvasId)
  if (change) return { ...(change.status ? { status: change.status } : {}), change }
  return bookStatus ? { status: bookStatus } : {}
}

/** The later of two changes (a tie: the first). */
function later(a: { when: string; by?: string; who?: string } | undefined, b: { when: string; by?: string; who?: string } | undefined) {
  const pick = !a ? b : !b ? a : Date.parse(b.when) > Date.parse(a.when) ? b : a
  return pick ? { ...((pick.by ?? pick.who) ? { by: pick.by ?? pick.who } : {}), at: pick.when } : undefined
}

/** One row per surface of the TEI document, with the effective status and assignee. */
export function canvasRowsOfDoc(doc: Document): CanvasRow[] {
  const facsimile = doc.getElementsByTagNameNS(TEI_NS, 'facsimile')[0]
  if (!facsimile) return []
  const rev = doc.getElementsByTagNameNS(TEI_NS, 'revisionDesc')[0]
  const statusChanges = readStatusChanges(rev)
  const assignments = readAssignmentChanges(rev)
  const bookStatus = rev?.getAttribute('status') || undefined
  const surfaces = Array.from(facsimile.getElementsByTagNameNS(TEI_NS, 'surface'))
  const ids = surfaceIdsOf(doc)
  return surfaces.map((el, i) => {
    const id = ids[i]
    const s = canvasStatusOf(statusChanges, bookStatus, id)
    const aChange = latestApplicable(assignments, id)
    const assignee = assigneeText(aChange?.assignee)
    const row: CanvasRow = { index: i + 1, n: el.getAttribute('n') || String(i + 1) }
    if (id) row.id = id
    const sameAs = el.getAttribute('sameAs')
    if (sameAs) row.canvas = sameAs
    const graphic = Array.from(el.children).find((c) => c.localName === 'graphic')?.getAttribute('url')
    if (graphic) row.graphic = graphic
    if (s.status) row.status = s.status
    if (s.change) row.statusChange = s.change
    if (assignee) row.assignee = assignee
    if (aChange) row.assignmentChange = aChange
    const last = later(s.change, aChange)
    if (last) row.last = last
    return row
  })
}

/** The canvases of a TEI text. Throws when it is not well-formed. */
export function readCanvasRows(xml: string, parser: DOMParser): CanvasRow[] {
  const doc = parser.parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new StatusChangeError('not well-formed XML')
  return canvasRowsOfDoc(doc)
}

/** Does any status or assignment change in the file name canvases? Only then does the book have per-canvas values. */
export function hasCanvasChanges(changes: readonly { target?: readonly string[] }[]): boolean {
  return changes.some((c) => c.target !== undefined)
}

/** What the book list shows for a book whose canvases differ (the index fields of Stage 5b). */
export interface CanvasSummary {
  /** Canvases per status id as written (ids not in the list included); only ids that occur. */
  statusCounts: Record<string, number>
  /** Canvases with no status. */
  statusUnset: number
  /** The one assignee when every canvas has the same one; absent when nobody or when they differ. */
  assignee?: string
  /** The distinct assignees, sorted, only when the canvases differ ("several"). */
  assignees?: string[]
}

export function summarizeCanvasRows(rows: readonly CanvasRow[]): CanvasSummary {
  const statusCounts: Record<string, number> = {}
  let statusUnset = 0
  for (const r of rows) {
    if (r.status) statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1
    else statusUnset++
  }
  const out: CanvasSummary = { statusCounts, statusUnset }
  const first = rows[0]?.assignee
  const same = rows.every((r) => (r.assignee ?? '').toLowerCase() === (first ?? '').toLowerCase())
  if (rows.length > 0 && same) {
    if (first) out.assignee = first
  } else if (rows.length > 0) {
    const names = [...new Set(rows.map((r) => r.assignee).filter((a): a is string => !!a))].sort((a, b) => a.localeCompare(b))
    out.assignees = names
  }
  return out
}

/**
 * What a book list shows for a status: one status when every canvas has it, else the counts. Works on index
 * fields; an entry without `statusCounts` (an older index, or a book never edited per canvas) is its `status`.
 */
export function bookStatusView(entry: {
  status?: string
  statusCounts?: Record<string, number>
  statusUnset?: number
}): { kind: 'one'; status?: string } | { kind: 'mixed'; counts: Record<string, number>; unset: number } {
  const counts = entry.statusCounts
  if (!counts) return { kind: 'one', ...(entry.status ? { status: entry.status } : {}) }
  const ids = Object.entries(counts).filter(([, n]) => n > 0)
  const unset = entry.statusUnset ?? 0
  if (ids.length === 0) return { kind: 'one' }
  if (ids.length === 1 && unset === 0) return { kind: 'one', status: ids[0][0] }
  return { kind: 'mixed', counts: Object.fromEntries(ids), unset }
}

/** What a book list shows for the assignee: one name, "several", or nobody. Works on index fields. */
export function bookAssigneeView(entry: { assignee?: string; assignees?: string[] }): { kind: 'none' } | { kind: 'one'; name: string } | { kind: 'several'; names: string[] } {
  if (entry.assignees) return { kind: 'several', names: entry.assignees }
  return entry.assignee ? { kind: 'one', name: entry.assignee } : { kind: 'none' }
}

// ---- Writing ----

/** An edit of some canvases: `undefined` leaves that value alone, `null` clears it. */
export interface CanvasEdit {
  /** Canvas ids (`surface/@xml:id`). */
  ids: readonly string[]
  status?: string | null
  assignee?: Assignee | null
}

export interface CanvasEditResult {
  text: string
  /** The status change written, when any canvas's status differed. */
  status?: StatusChange
  /** The assignment change written, when any canvas's assignee differed. */
  assignment?: AssignmentChange
}

/**
 * Write a status and/or an assignee for some canvases, as inserted lines in `revisionDesc` (one line per kind, naming
 * only the canvases whose value changes) and nothing else: `@status` stays as it is, the rest of the file is byte for
 * byte. Returns null when nothing differs. Throws StatusChangeError when a canvas has no `xml:id` in the file, or when
 * the edit cannot be made safely.
 */
export function applyCanvasEdit(xml: string, edit: CanvasEdit, login: string, now: Date, parser: DOMParser): CanvasEditResult | null {
  if (edit.ids.length === 0) return null
  const doc = parser.parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new StatusChangeError('the file is not well-formed XML')
  const known = new Set(surfaceIdsOf(doc).filter((id): id is string => !!id))
  const missing = edit.ids.filter((id) => !known.has(id))
  if (missing.length > 0) {
    throw new StatusChangeError(
      `${missing.length === 1 ? `canvas "${missing[0]}" has` : `${missing.length} canvases have`} no xml:id in the file, so ${missing.length === 1 ? 'it' : 'they'} cannot be given a status or an assignee one by one`,
    )
  }
  const rev = doc.getElementsByTagNameNS(TEI_NS, 'revisionDesc')[0]
  const bookStatus = rev?.getAttribute('status') || undefined
  const result: CanvasEditResult = { text: xml }
  let text = xml

  if (edit.status !== undefined) {
    const want = edit.status ?? undefined
    const statusChanges = readStatusChanges(rev)
    const ids = edit.ids.filter((id) => canvasStatusOf(statusChanges, bookStatus, id).status !== want)
    if (ids.length > 0) {
      const change = newStatusChange(edit.status, login, now, targetOf(ids))
      const next = setStatusChangeText(text, change, parser)
      assertOnlyInsertedChange(text, next, statusChangeXml(change), false)
      text = next
      result.status = change
    }
  }
  if (edit.assignee !== undefined) {
    const want = assigneeText(edit.assignee)
    const assignments = readAssignmentChanges(rev)
    const ids = edit.ids.filter((id) => assigneeText(latestApplicable(assignments, id)?.assignee) !== want)
    if (ids.length > 0) {
      const change = newAssignmentChange(edit.assignee, login, now, targetOf(ids))
      const next = setAssignmentChangeText(text, change, parser)
      assertOnlyAssignmentEdit(text, next, change)
      text = next
      result.assignment = change
    }
  }
  if (!result.status && !result.assignment) return null
  result.text = text
  return result
}

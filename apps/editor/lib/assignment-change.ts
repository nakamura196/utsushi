// Who a book is assigned to (docs/plans/workflow-status.md (c)). Off unless `"assignment": true` in `.tei-editor.json`.
//
// Kept as a history in `revisionDesc` next to the status changes, newest first. `@who` is who assigned; the
// assignee is the `name` inside: `@ref` for a GitHub account, text for someone without one. A change with no `name`
// clears the assignment.
//
//   <change type="assignment" when="2026-12-09T00:00:00Z" who="https://github.com/lead"><name ref="https://github.com/corrector"/></change>
//   <change type="assignment" when="2026-12-09T00:00:00Z" who="https://github.com/lead"><name>山田</name></change>
//   <change type="assignment" when="2026-12-10T00:00:00Z" who="https://github.com/lead"/>
//
// The status changes and these never touch each other: each reader looks only at its own `@type`, and each
// writer only inserts one line (`insertChangeText` in status-change.ts).
//
// This module is pure and imports nothing at run time but status-change.ts, so the Node index script can load it.

import {
  changeTime,
  githubPersonUri,
  GITHUB_PERSON,
  parseTarget,
  latestApplicable,
  surfaceIdsOf,
  insertChangeText,
  insertHeaderChange,
  assertOnlyInsertedChange,
  StatusChangeError,
} from './status-change.ts'

export const ASSIGNMENT_CHANGE_TYPE = 'assignment'

/** A GitHub account (`login`) or someone without one (`name`, free text). Exactly one is set. */
export interface Assignee {
  login?: string
  name?: string
}

export interface AssignmentChange {
  when: string
  /** GitHub login of who assigned (from `@who`). */
  by?: string
  /** `@who` as written, when it is not a GitHub account URL. */
  who?: string
  /** Absent = the assignment was cleared. */
  assignee?: Assignee
  /** `@target` as written, split at white space: the canvases this is about; absent = the whole book (Stage 5b). */
  target?: string[]
}

const TEI_NS = 'http://www.tei-c.org/ns/1.0'

/** The assignee as one string, the form used in the index, the list and the CSV: the login, else the text. */
export function assigneeText(a: Assignee | null | undefined): string | undefined {
  return a?.login ?? a?.name ?? undefined
}

/** An assignee from what a person typed or picked: text that is a valid GitHub login given as a choice stays a login. */
export function assigneeFrom(text: string, isLogin: boolean): Assignee | null {
  const t = text.trim().replace(/\s+/g, ' ')
  if (!t) return null
  if (isLogin) {
    githubPersonUri(t) // validates
    return { login: t }
  }
  return { name: t }
}

/** The record for `assignee` (null clears) set by `login` at `now`. */
export function newAssignmentChange(assignee: Assignee | null, login: string, now: Date, target?: readonly string[]): AssignmentChange {
  githubPersonUri(login)
  const c: AssignmentChange = { when: changeTime(now), by: login }
  if (target) c.target = [...target]
  if (assignee?.login) c.assignee = { login: assignee.login }
  else if (assignee?.name) c.assignee = { name: assignee.name }
  if (assignee?.login) githubPersonUri(assignee.login)
  return c
}

function who(c: { by?: string; who?: string }): string | undefined {
  return c.by ? githubPersonUri(c.by) : c.who
}

function escAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
}
function escText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** The record as one element (a line). */
export function assignmentChangeXml(c: AssignmentChange): string {
  const attrs = [['type', ASSIGNMENT_CHANGE_TYPE], ['when', c.when]]
  const w = who(c)
  if (w) attrs.push(['who', w])
  if (c.target) attrs.push(['target', c.target.join(' ')])
  const open = `<change ${attrs.map(([k, v]) => `${k}="${escAttr(v)}"`).join(' ')}`
  if (c.assignee?.login) return `${open}><name ref="${escAttr(githubPersonUri(c.assignee.login))}"/></change>`
  if (c.assignee?.name) return `${open}><name>${escText(c.assignee.name)}</name></change>`
  return `${open}/>`
}

function assigneeOf(ref: string | null | undefined, text: string): Assignee | undefined {
  const m = ref ? GITHUB_PERSON.exec(ref) : null
  if (m) return { login: m[1] }
  const t = text.replace(/\s+/g, ' ').trim()
  if (t) return { name: t }
  if (ref) return { name: ref }
  return undefined
}

function fromParts(when: string | null | undefined, whoAttr: string | null | undefined, ref: string | null | undefined, text: string, targetAttr?: string | null): AssignmentChange | null {
  if (!when) return null
  const c: AssignmentChange = { when }
  const target = parseTarget(targetAttr)
  if (target) c.target = target
  if (whoAttr) {
    const m = GITHUB_PERSON.exec(whoAttr)
    if (m) c.by = m[1]
    else c.who = whoAttr
  }
  const a = assigneeOf(ref, text)
  if (a) c.assignee = a
  return c
}

/** All assignment changes in a revisionDesc element (DOM), in document order = newest first. */
export function readAssignmentChanges(revisionDesc: Element | null | undefined): AssignmentChange[] {
  if (!revisionDesc) return []
  const out: AssignmentChange[] = []
  for (const el of Array.from(revisionDesc.getElementsByTagNameNS(TEI_NS, 'change'))) {
    if (el.getAttribute('type') !== ASSIGNMENT_CHANGE_TYPE) continue
    const parent = el.parentElement
    if (parent !== revisionDesc && !(parent?.localName === 'listChange' && parent.parentElement === revisionDesc)) continue
    const name = Array.from(el.children).find((c) => c.localName === 'name') ?? null
    const c = fromParts(el.getAttribute('when'), el.getAttribute('who'), name?.getAttribute('ref'), name?.textContent ?? '', el.getAttribute('target'))
    if (c) out.push(c)
  }
  return out
}

/**
 * The current assignee of the whole book (as text) from changes newest first: the latest change that is about the
 * whole book (no `@target`). Undefined when none or cleared. Changes about some canvases do not count here.
 */
export function currentAssignee(changes: readonly AssignmentChange[]): string | undefined {
  return assigneeText(latestApplicable(changes, undefined)?.assignee)
}

/** The assignee of one canvas: the latest change that names it or the whole book. */
export function canvasAssignee(changes: readonly AssignmentChange[], canvasId: string | undefined): { assignee?: string; change?: AssignmentChange } {
  const change = latestApplicable(changes, canvasId)
  const assignee = assigneeText(change?.assignee)
  return { ...(assignee ? { assignee } : {}), ...(change ? { change } : {}) }
}

// ---- Text edit (file-per-book) ----

/** Add `change` as the newest assignment change: one inserted line, nothing else in the file changes. */
export function setAssignmentChangeText(xml: string, change: AssignmentChange, parser: DOMParser): string {
  const element = assignmentChangeXml(change)
  return insertChangeText(xml, element, parser, (rev) => readAssignmentChanges(rev).map(assignmentChangeXml))
}

/**
 * The safety check for an assignment: `after` differs from `before` only by the one inserted line. Unlike a
 * status change, the `<revisionDesc` start tag must not change at all. Throws StatusChangeError otherwise.
 */
export function assertOnlyAssignmentEdit(before: string, after: string, change: AssignmentChange): void {
  assertOnlyInsertedChange(before, after, assignmentChangeXml(change), false)
}

/**
 * The shared core of writing an assignment into one TEI file (a book file in the OCR layout, a page file in the
 * genetic layout): null when the file already has that assignee (no empty history line), else the edited text and
 * the change. Checks that only one line was inserted; throws StatusChangeError otherwise.
 */
export function applyAssignment(
  xml: string,
  assignee: Assignee | null,
  login: string,
  now: Date,
  parser: DOMParser,
): { text: string; change: AssignmentChange } | null {
  const doc = parser.parseFromString(xml, 'application/xml')
  const rev = doc.getElementsByTagNameNS(TEI_NS, 'revisionDesc')[0]
  const changes = readAssignmentChanges(rev)
  const want = assignee ? (assignee.login ?? assignee.name) : undefined
  if (changes.some((c) => c.target !== undefined)) {
    // Some canvases were assigned one by one: the whole book is already so only when every canvas has that value.
    const values = surfaceIdsOf(doc).map((id) => assigneeText(latestApplicable(changes, id)?.assignee))
    if (values.length > 0 ? values.every((v) => v === want) : currentAssignee(changes) === want) return null
  } else if (currentAssignee(changes) === want) {
    return null
  }
  const change = newAssignmentChange(assignee, login, now)
  const text = setAssignmentChangeText(xml, change, parser)
  assertOnlyAssignmentEdit(xml, text, change)
  return { text, change }
}

/** The current assignee of a TEI file's text (null parse problems give undefined). */
export function assigneeOfText(xml: string, parser: DOMParser): string | undefined {
  const doc = parser.parseFromString(xml, 'application/xml')
  return currentAssignee(readAssignmentChanges(doc.getElementsByTagNameNS(TEI_NS, 'revisionDesc')[0]))
}

// ---- xml2js (the OCR editor keeps the teiHeader as parsed by xml2js, `explicitArray: false`) ----

type XmlNode = Record<string, unknown>

function textOf(n: unknown): string {
  if (typeof n === 'string') return n
  if (n && typeof n === 'object' && typeof (n as XmlNode)._ === 'string') return (n as XmlNode)._ as string
  return ''
}

/** All assignment changes in an xml2js revisionDesc node, newest first. */
export function headerAssignmentChanges(revisionDesc: unknown): AssignmentChange[] {
  if (!revisionDesc || typeof revisionDesc !== 'object' || Array.isArray(revisionDesc)) return []
  const r = revisionDesc as XmlNode
  const lists = r.listChange === undefined ? [] : Array.isArray(r.listChange) ? r.listChange : [r.listChange]
  const pools = [r.change, ...lists.map((l) => (l && typeof l === 'object' ? (l as XmlNode).change : undefined))]
  const out: AssignmentChange[] = []
  for (const pool of pools) {
    const items = pool === undefined ? [] : Array.isArray(pool) ? pool : [pool]
    for (const item of items) {
      if (!item || typeof item !== 'object') continue
      const a = ((item as XmlNode).$ ?? {}) as XmlNode
      if (a.type !== ASSIGNMENT_CHANGE_TYPE) continue
      const nameNode = (item as XmlNode).name
      const ref = nameNode && typeof nameNode === 'object' ? (((nameNode as XmlNode).$ as XmlNode | undefined)?.ref as string | undefined) : undefined
      const c = fromParts(a.when as string | undefined, a.who as string | undefined, ref, textOf(nameNode), typeof a.target === 'string' ? a.target : null)
      if (c) out.push(c)
    }
  }
  return out
}

/** A copy of an xml2js revisionDesc node with the assignment change put in, first in its list (earlier ones are kept). */
export function withHeaderAssignmentChange(revisionDesc: XmlNode, change: AssignmentChange): XmlNode {
  const attrs: XmlNode = { type: ASSIGNMENT_CHANGE_TYPE, when: change.when }
  const w = who(change)
  if (w) attrs.who = w
  if (change.target) attrs.target = change.target.join(' ')
  const node: XmlNode = { $: attrs }
  if (change.assignee?.login) node.name = { $: { ref: githubPersonUri(change.assignee.login) } }
  else if (change.assignee?.name) node.name = change.assignee.name
  return insertHeaderChange(revisionDesc, node)
}

export { StatusChangeError as AssignmentChangeError }

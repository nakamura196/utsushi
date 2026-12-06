// Who changed a status, and when (docs/plans/status-by.md, docs/plans/workflow-status.md (b)).
//
// Shared by both book layouts: the status of a book file (OCR, file-per-book) and of a page file (genetic,
// folder-per-book). Each change adds one TEI element to the file's revisionDesc, newest first:
//
//   <change type="status" status="done" when="2026-12-03T05:12:00Z" who="https://github.com/editor1"/>
//
// A cleared status ("not set") is a change without @status. "The latest change" is the first status change, which
// is also right for files written when only one record was kept (replaced on every change).
// `revisionDesc` may hold `change` elements directly or a `listChange` (TEI allows one or the other), so the
// record goes inside `listChange` when there is one.
//
// This module is pure and imports nothing at run time, so the Node index script can load it too.

export const STATUS_CHANGE_TYPE = 'status'

export interface StatusChange {
  /** The status set by this change; absent when the status was cleared. */
  status?: string
  /** ISO 8601, UTC, whole seconds. */
  when: string
  /** GitHub login of the person who changed it (from `@who`); absent when `@who` names no GitHub account. */
  by?: string
  /** `@who` as written, when it is not a GitHub account URL. */
  who?: string
  /**
   * `@target` as written, split at white space (`["#p0012", "#p0013"]`): the change is about those canvases only
   * (docs/plans/workflow-status.md, Stage 5b). Absent = about the whole book.
   */
  target?: string[]
}

const TEI_NS = 'http://www.tei-c.org/ns/1.0'
export const GITHUB_PERSON = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))$/

export class StatusChangeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StatusChangeError'
  }
}

/** `@who` for a GitHub login. */
export function githubPersonUri(login: string): string {
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(login)) throw new StatusChangeError(`not a GitHub login: ${login}`)
  return `https://github.com/${login}`
}

/** Whole seconds, UTC: "2026-12-03T05:12:00Z". */
export function changeTime(now: Date): string {
  return now.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** The record for a status set (or, with null, cleared) by `login` at `now`; `target` = the canvases it is about. */
export function newStatusChange(status: string | null, login: string, now: Date, target?: readonly string[]): StatusChange {
  githubPersonUri(login) // validates
  const c: StatusChange = { when: changeTime(now), by: login }
  if (status) c.status = status
  if (target) c.target = [...target]
  return c
}

// ---- Per-canvas changes (`@target`, Stage 5b) ----

/** What a surface's `xml:id` must look like to be written into `@target` (an XML name without a colon). */
export const XML_ID = /^[A-Za-z_][A-Za-z0-9._-]*$/

/** `@target` text to the tokens it holds; undefined when the attribute is absent. */
export function parseTarget(raw: string | null | undefined): string[] | undefined {
  return typeof raw === 'string' ? raw.split(/\s+/).filter(Boolean) : undefined
}

/** The `@target` tokens for canvas ids: `["p1", "p2"]` gives `["#p1", "#p2"]`. Throws when an id cannot be a reference. */
export function targetOf(ids: readonly string[]): string[] {
  return ids.map((id) => {
    if (!XML_ID.test(id)) throw new StatusChangeError(`"${id}" cannot be used as a canvas reference`)
    return `#${id}`
  })
}

/**
 * Does a change apply to a canvas? A change without `@target` applies to the whole book, so to every canvas
 * (also one without an id: pass undefined). One with `@target` applies to the canvases it names.
 */
export function changeApplies(change: { target?: readonly string[] }, canvasId?: string): boolean {
  if (change.target === undefined) return true
  return canvasId !== undefined && change.target.includes(`#${canvasId}`)
}

/** The latest change that applies to the canvas = the first one that does, in a list newest first. */
export function latestApplicable<T extends { target?: readonly string[] }>(changes: readonly T[], canvasId?: string): T | undefined {
  return changes.find((c) => changeApplies(c, canvasId))
}

/** The ids of the surfaces of a TEI document in order; undefined for one without `xml:id` (it cannot be targeted). */
export function surfaceIdsOf(doc: Document): (string | undefined)[] {
  const facsimile = doc.getElementsByTagNameNS(TEI_NS, 'facsimile')[0]
  if (!facsimile) return []
  return Array.from(facsimile.getElementsByTagNameNS(TEI_NS, 'surface')).map(
    (el) => el.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'id') || undefined,
  )
}

function fromAttributes(get: (name: string) => string | null | undefined): StatusChange | null {
  const when = get('when')
  if (!when) return null
  const c: StatusChange = { when }
  const status = get('status')
  if (status) c.status = status
  const who = get('who')
  if (who) {
    const m = GITHUB_PERSON.exec(who)
    if (m) c.by = m[1]
    else c.who = who
  }
  const target = parseTarget(get('target'))
  if (target) c.target = target
  return c
}

/** All status changes in a revisionDesc element (DOM), in document order = newest first. */
export function readStatusChanges(revisionDesc: Element | null | undefined): StatusChange[] {
  if (!revisionDesc) return []
  const out: StatusChange[] = []
  for (const el of Array.from(revisionDesc.getElementsByTagNameNS(TEI_NS, 'change'))) {
    if (el.getAttribute('type') !== STATUS_CHANGE_TYPE) continue
    const parent = el.parentElement
    if (parent !== revisionDesc && !(parent?.localName === 'listChange' && parent.parentElement === revisionDesc)) continue
    const c = fromAttributes((n) => el.getAttribute(n))
    if (c) out.push(c)
  }
  return out
}

/** The latest status change in a revisionDesc element (DOM) = the first one, or null. */
export function readStatusChange(revisionDesc: Element | null | undefined): StatusChange | null {
  return readStatusChanges(revisionDesc)[0] ?? null
}

/**
 * For each status id, the latest change that set it (`changes` newest first). A change without a status
 * (cleared) sets nothing. A book sent back (checked, in progress, done again) counts the latest "done".
 */
export function latestChangePerStatus(changes: readonly StatusChange[]): Record<string, { by: string; at: string }> {
  const out: Record<string, { by: string; at: string }> = {}
  for (const c of changes) {
    if (!c.status || out[c.status]) continue
    out[c.status] = { by: c.by ?? c.who ?? '', at: c.when }
  }
  return out
}

function escAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
}

function attributes(c: StatusChange): [string, string][] {
  const attrs: [string, string][] = [['type', STATUS_CHANGE_TYPE]]
  if (c.status) attrs.push(['status', c.status])
  attrs.push(['when', c.when])
  if (c.by) attrs.push(['who', githubPersonUri(c.by)])
  else if (c.who) attrs.push(['who', c.who])
  if (c.target) attrs.push(['target', c.target.join(' ')])
  return attrs
}

/** The record as one empty element. */
export function statusChangeXml(c: StatusChange): string {
  return `<change ${attributes(c).map(([k, v]) => `${k}="${escAttr(v)}"`).join(' ')}/>`
}

// ---- Text edit (file-per-book: the rest of the file must stay byte for byte) ----

const REVISION_DESC = /<revisionDesc(?=[\s/>])[^>]*?(\/?)>/g
const LIST_CHANGE_START = /<listChange(?=[\s/>])[^>]*?(\/?)>/y

function indentBefore(xml: string, pos: number): string {
  const lineStart = xml.lastIndexOf('\n', pos - 1) + 1
  const m = /^[ \t]*/.exec(xml.slice(lineStart, pos))
  return m ? m[0] : ''
}

/**
 * Add `change` as the newest status change in `revisionDesc`, as a text edit inside it: everything outside
 * `revisionDesc` stays as it was, and the earlier changes are kept. Throws StatusChangeError when that cannot be
 * done safely.
 */
export function setStatusChangeText(xml: string, change: StatusChange, parser: DOMParser): string {
  return insertChangeText(xml, statusChangeXml(change), parser, (rev) => readStatusChanges(rev).map(statusChangeXml))
}

/**
 * Insert one `change` element (a line) as the first child of `revisionDesc` (inside `listChange` when it starts with
 * one). Shared by the status and assignment changes. `read` lists, as text, the changes of the element's own type in
 * a revisionDesc; the check is that the new one reads back first, the earlier ones are all still there, and nothing
 * outside revisionDesc changed.
 */
export function insertChangeText(xml: string, element: string, parser: DOMParser, read: (revisionDesc: Element) => string[]): string {
  const revs = [...xml.matchAll(REVISION_DESC)]
  if (revs.length !== 1) throw new StatusChangeError(revs.length ? 'the file has more than one <revisionDesc>' : 'the file has no <revisionDesc>')
  const rev = revs[0]
  const revStart = rev.index!
  const revTagEnd = revStart + rev[0].length
  const selfClosing = rev[1] === '/'
  const revEnd = selfClosing ? revTagEnd : xml.indexOf('</revisionDesc>', revTagEnd)
  if (revEnd < 0) throw new StatusChangeError('<revisionDesc> is not closed')
  const indent = indentBefore(xml, revStart)
  const before = parser.parseFromString(xml, 'application/xml')
  const beforeRev = before.getElementsByTagNameNS(TEI_NS, 'revisionDesc')[0]
  const beforeChanges = beforeRev ? read(beforeRev) : []

  let out: string
  const inner = xml.slice(revTagEnd, revEnd)
  if (selfClosing) {
    const open = rev[0].replace(/\s*\/>$/, '>')
    out = `${xml.slice(0, revStart)}${open}\n${indent}  ${element}\n${indent}</revisionDesc>${xml.slice(revTagEnd)}`
  } else {
    // Inside listChange when revisionDesc starts with one (TEI: change+ or listChange, not both).
    const ws = /^\s*/.exec(inner)![0]
    LIST_CHANGE_START.lastIndex = revTagEnd + ws.length
    const list = LIST_CHANGE_START.exec(xml)
    if (list && list[1] === '/') throw new StatusChangeError('<listChange/> is empty')
    const after = list ? list.index + list[0].length : revTagEnd
    const childIndent = list ? `${indentBefore(xml, list.index)}  ` : `${indent}  `
    // Follow the file's layout: a new line when the children are on their own lines, inline otherwise.
    const sep = /^[ \t]*\r?\n/.test(xml.slice(after)) ? `\n${childIndent}` : ''
    out = `${xml.slice(0, after)}${sep}${element}${xml.slice(after)}`
  }

  const tail = selfClosing ? xml.slice(revTagEnd) : xml.slice(revEnd)
  if (!out.startsWith(xml.slice(0, revStart)) || !out.endsWith(tail)) throw new StatusChangeError('the edit changed more than revisionDesc')
  const doc = parser.parseFromString(out, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new StatusChangeError('the edited file is not well-formed XML')
  const revEls = doc.getElementsByTagNameNS(TEI_NS, 'revisionDesc')
  if (revEls.length !== 1) throw new StatusChangeError('the edited file does not have exactly one revisionDesc')
  const back = read(revEls[0])
  if (back.length !== beforeChanges.length + 1 || back[0] !== element || beforeChanges.some((c, i) => c !== back[i + 1])) {
    throw new StatusChangeError('the edited file does not read back with the new change')
  }
  return out
}

const REVISION_DESC_START_TAG = /<revisionDesc(?=[\s/>])[^>]*>/

/**
 * The safety check for a status change: `after` may differ from `before` only in the `<revisionDesc` start tag
 * (the @status attribute) and the one inserted line holding `change`. Throws StatusChangeError otherwise.
 * A self-closing `<revisionDesc/>` gains a closing tag as well; that case is checked by setStatusChangeText.
 */
export function assertOnlyStatusEdit(before: string, after: string, change: StatusChange): void {
  assertOnlyInsertedChange(before, after, statusChangeXml(change), true)
}

/**
 * `after` may differ from `before` only by the one inserted line `element` (and, with `allowStartTag`, the
 * `<revisionDesc` start tag). Throws StatusChangeError otherwise.
 */
export function assertOnlyInsertedChange(before: string, after: string, element: string, allowStartTag: boolean): void {
  const beforeTag = REVISION_DESC_START_TAG.exec(before)
  if (beforeTag && beforeTag[0].endsWith('/>')) return
  const at = after.indexOf(element)
  if (at < 0) throw new StatusChangeError('the edited file does not contain the new change')
  const lineStart = after.lastIndexOf('\n', at - 1)
  const lead = /^[ \t]*$/.test(after.slice(lineStart + 1, at)) && lineStart >= 0 ? lineStart : at
  const without = after.slice(0, lead) + after.slice(at + element.length)
  const normalize = (x: string) => (allowStartTag ? x.replace(REVISION_DESC_START_TAG, '<revisionDesc>') : x)
  if (normalize(without) !== normalize(before)) {
    throw new StatusChangeError(allowStartTag ? 'the edit changed more than the revisionDesc start tag and one line' : 'the edit changed more than one line')
  }
}

// ---- xml2js (the OCR editor keeps the teiHeader as parsed by xml2js, `explicitArray: false`) ----

type XmlNode = Record<string, unknown>

function isStatusChangeNode(n: unknown): boolean {
  return !!n && typeof n === 'object' && ((n as XmlNode).$ as XmlNode | undefined)?.type === STATUS_CHANGE_TYPE
}

function withRecord(changes: unknown, node: XmlNode): unknown[] {
  const list = changes === undefined ? [] : Array.isArray(changes) ? changes : [changes]
  return [node, ...list]
}

/** All status changes in an xml2js revisionDesc node, newest first. */
export function headerStatusChanges(revisionDesc: unknown): StatusChange[] {
  if (!revisionDesc || typeof revisionDesc !== 'object' || Array.isArray(revisionDesc)) return []
  const r = revisionDesc as XmlNode
  const lists = r.listChange === undefined ? [] : Array.isArray(r.listChange) ? r.listChange : [r.listChange]
  const pools = [r.change, ...lists.map((l) => (l && typeof l === 'object' ? (l as XmlNode).change : undefined))]
  const out: StatusChange[] = []
  for (const pool of pools) {
    const items = pool === undefined ? [] : Array.isArray(pool) ? pool : [pool]
    for (const item of items) {
      if (!isStatusChangeNode(item)) continue
      const a = (item as XmlNode).$ as XmlNode
      const c = fromAttributes((n) => (typeof a[n] === 'string' ? (a[n] as string) : null))
      if (c) out.push(c)
    }
  }
  return out
}

/** The latest status change in an xml2js revisionDesc node, or null. */
export function headerStatusChange(revisionDesc: unknown): StatusChange | null {
  return headerStatusChanges(revisionDesc)[0] ?? null
}

/** A copy of an xml2js revisionDesc node with the new status change put in, first in its list (earlier ones are kept). */
export function withHeaderStatusChange(revisionDesc: XmlNode, change: StatusChange): XmlNode {
  return insertHeaderChange(revisionDesc, { $: Object.fromEntries(attributes(change)) })
}

/** A copy of an xml2js revisionDesc node with a `change` node put in first (inside `listChange` when there is one). */
export function insertHeaderChange(revisionDesc: XmlNode, node: XmlNode): XmlNode {
  const r = { ...revisionDesc }
  if (r.listChange !== undefined && !Array.isArray(r.listChange) && typeof r.listChange === 'object') {
    const l = { ...(r.listChange as XmlNode) }
    l.change = withRecord(l.change, node)
    r.listChange = l
  } else if (r.listChange === undefined) {
    r.change = withRecord(r.change, node)
  }
  // Several listChange: not touched (not written by this editor).
  return r
}

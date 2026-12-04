// Who last changed a status, and when (docs/plans/status-by.md).
//
// Shared by both book layouts: the status of a book file (OCR, file-per-book) and of a page file (genetic,
// folder-per-book). The record is one TEI element in the file's revisionDesc, replaced on every change:
//
//   <change type="status" status="done" when="2026-12-03T05:12:00Z" who="https://github.com/editor1"/>
//
// A cleared status ("not set") is a change without @status. The history of earlier changes is in Git.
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
}

const TEI_NS = 'http://www.tei-c.org/ns/1.0'
const GITHUB_PERSON = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))$/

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

/** The record for a status set (or, with null, cleared) by `login` at `now`. */
export function newStatusChange(status: string | null, login: string, now: Date): StatusChange {
  githubPersonUri(login) // validates
  const c: StatusChange = { when: changeTime(now), by: login }
  if (status) c.status = status
  return c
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
  return c
}

/** The status record in a revisionDesc element (DOM), or null. */
export function readStatusChange(revisionDesc: Element | null | undefined): StatusChange | null {
  if (!revisionDesc) return null
  for (const el of Array.from(revisionDesc.getElementsByTagNameNS(TEI_NS, 'change'))) {
    if (el.getAttribute('type') !== STATUS_CHANGE_TYPE) continue
    const parent = el.parentElement
    if (parent !== revisionDesc && !(parent?.localName === 'listChange' && parent.parentElement === revisionDesc)) continue
    return fromAttributes((n) => el.getAttribute(n))
  }
  return null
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
  return attrs
}

/** The record as one empty element. */
export function statusChangeXml(c: StatusChange): string {
  return `<change ${attributes(c).map(([k, v]) => `${k}="${escAttr(v)}"`).join(' ')}/>`
}

// ---- Text edit (file-per-book: the rest of the file must stay byte for byte) ----

const REVISION_DESC = /<revisionDesc(?=[\s/>])[^>]*?(\/?)>/g
const LIST_CHANGE_START = /<listChange(?=[\s/>])[^>]*?(\/?)>/y
const STATUS_CHANGE_TAG = /<change(?=[\s/>])[^>]*\stype\s*=\s*("status"|'status')[^>]*\/>/g

function indentBefore(xml: string, pos: number): string {
  const lineStart = xml.lastIndexOf('\n', pos - 1) + 1
  const m = /^[ \t]*/.exec(xml.slice(lineStart, pos))
  return m ? m[0] : ''
}

/**
 * Put `change` in place of the file's status record, or add it, as a text edit inside `revisionDesc`:
 * everything outside `revisionDesc` stays as it was. Throws StatusChangeError when that cannot be done safely.
 */
export function setStatusChangeText(xml: string, change: StatusChange, parser: DOMParser): string {
  const revs = [...xml.matchAll(REVISION_DESC)]
  if (revs.length !== 1) throw new StatusChangeError(revs.length ? 'the file has more than one <revisionDesc>' : 'the file has no <revisionDesc>')
  const rev = revs[0]
  const revStart = rev.index!
  const revTagEnd = revStart + rev[0].length
  const selfClosing = rev[1] === '/'
  const revEnd = selfClosing ? revTagEnd : xml.indexOf('</revisionDesc>', revTagEnd)
  if (revEnd < 0) throw new StatusChangeError('<revisionDesc> is not closed')
  const element = statusChangeXml(change)
  const indent = indentBefore(xml, revStart)

  let out: string
  const inner = xml.slice(revTagEnd, revEnd)
  const existing = selfClosing ? [] : [...inner.matchAll(STATUS_CHANGE_TAG)]
  if (existing.length > 1) throw new StatusChangeError('<revisionDesc> has more than one status change')
  if (existing.length === 1) {
    const at = revTagEnd + existing[0].index!
    out = xml.slice(0, at) + element + xml.slice(at + existing[0][0].length)
  } else if (selfClosing) {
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

  // The check: nothing outside revisionDesc changed, well-formed, and the record reads back.
  const tail = selfClosing ? xml.slice(revTagEnd) : xml.slice(revEnd)
  if (!out.startsWith(xml.slice(0, revStart)) || !out.endsWith(tail)) throw new StatusChangeError('the edit changed more than revisionDesc')
  const doc = parser.parseFromString(out, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new StatusChangeError('the edited file is not well-formed XML')
  const revEls = doc.getElementsByTagNameNS(TEI_NS, 'revisionDesc')
  if (revEls.length !== 1) throw new StatusChangeError('the edited file does not have exactly one revisionDesc')
  const back = readStatusChange(revEls[0])
  if (!back || statusChangeXml(back) !== element) throw new StatusChangeError('the edited file does not read back with the new status change')
  return out
}

// ---- xml2js (the OCR editor keeps the teiHeader as parsed by xml2js, `explicitArray: false`) ----

type XmlNode = Record<string, unknown>

function isStatusChangeNode(n: unknown): boolean {
  return !!n && typeof n === 'object' && ((n as XmlNode).$ as XmlNode | undefined)?.type === STATUS_CHANGE_TYPE
}

function withRecord(changes: unknown, node: XmlNode): unknown[] {
  const list = changes === undefined ? [] : Array.isArray(changes) ? changes : [changes]
  const rest = list.filter((c) => !isStatusChangeNode(c))
  return [node, ...rest]
}

/** The status record in an xml2js revisionDesc node, or null. */
export function headerStatusChange(revisionDesc: unknown): StatusChange | null {
  if (!revisionDesc || typeof revisionDesc !== 'object' || Array.isArray(revisionDesc)) return null
  const r = revisionDesc as XmlNode
  const lists = r.listChange === undefined ? [] : Array.isArray(r.listChange) ? r.listChange : [r.listChange]
  const pools = [r.change, ...lists.map((l) => (l && typeof l === 'object' ? (l as XmlNode).change : undefined))]
  for (const pool of pools) {
    const items = pool === undefined ? [] : Array.isArray(pool) ? pool : [pool]
    const hit = items.find(isStatusChangeNode) as XmlNode | undefined
    if (hit) {
      const a = hit.$ as XmlNode
      return fromAttributes((n) => (typeof a[n] === 'string' ? (a[n] as string) : null))
    }
  }
  return null
}

/** A copy of an xml2js revisionDesc node with the status record put in (first in its list). */
export function withHeaderStatusChange(revisionDesc: XmlNode, change: StatusChange): XmlNode {
  const node: XmlNode = { $: Object.fromEntries(attributes(change)) }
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

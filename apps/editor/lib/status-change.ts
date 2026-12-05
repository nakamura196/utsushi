// Who last changed a status, and when (docs/plans/status-by.md).
//
// Shared by both book layouts: the status of a book file (OCR, file-per-book) and of a page file (genetic,
// folder-per-book). Each change of the status adds one TEI element to the file's revisionDesc, newest first
// (docs/plans/workflow-status.md, (b)); earlier records are never removed or rewritten:
//
//   <change type="status" status="done" when="2026-12-03T05:12:00Z" who="https://github.com/editor1"/>
//
// A cleared status ("not set") is a change without @status. "The latest" is the first record, so a file with
// one record (written before the history existed) reads the same.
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

/** All status records in a revisionDesc element (DOM), in file order (newest first when written by this editor). */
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

/** The latest status record (the first one) in a revisionDesc element (DOM), or null. */
export function readStatusChange(revisionDesc: Element | null | undefined): StatusChange | null {
  return readStatusChanges(revisionDesc)[0] ?? null
}

/** `{by, at}` of the latest change that set each status (the first record that names it); a book sent back counts its latest. */
export function latestPerStatus(changes: readonly StatusChange[]): Record<string, { by?: string; at: string }> {
  const out: Record<string, { by?: string; at: string }> = {}
  for (const c of changes) {
    if (!c.status || out[c.status]) continue
    const by = c.by ?? c.who
    out[c.status] = by ? { by, at: c.when } : { at: c.when }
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
 * Add `change` as the newest record, as a text edit inside `revisionDesc`: first inside its `listChange`, else
 * first inside `revisionDesc`. Earlier records and everything outside `revisionDesc` stay as they were; the one
 * thing added is one line. Throws StatusChangeError when that cannot be done safely.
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

  // The check: nothing outside revisionDesc changed, well-formed, the new record reads first, and the earlier
  // records are all still there, unchanged.
  const tail = selfClosing ? xml.slice(revTagEnd) : xml.slice(revEnd)
  if (!out.startsWith(xml.slice(0, revStart)) || !out.endsWith(tail)) throw new StatusChangeError('the edit changed more than revisionDesc')
  const doc = parser.parseFromString(out, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new StatusChangeError('the edited file is not well-formed XML')
  const revEls = doc.getElementsByTagNameNS(TEI_NS, 'revisionDesc')
  if (revEls.length !== 1) throw new StatusChangeError('the edited file does not have exactly one revisionDesc')
  const back = readStatusChanges(revEls[0])
  if (back.length === 0 || statusChangeXml(back[0]) !== element) throw new StatusChangeError('the edited file does not read back with the new status change')
  const beforeDoc = parser.parseFromString(xml, 'application/xml')
  const had = readStatusChanges(beforeDoc.getElementsByTagNameNS(TEI_NS, 'revisionDesc')[0])
  if (back.length !== had.length + 1 || back.slice(1).some((c, i) => statusChangeXml(c) !== statusChangeXml(had[i]))) {
    throw new StatusChangeError('the edited file does not keep the earlier status changes')
  }
  return out
}

/** `fresh` (newest first) in front of `existing`, leaving out a record that `existing` already has. */
export function mergeStatusChanges(fresh: readonly StatusChange[], existing: readonly StatusChange[]): StatusChange[] {
  const have = new Set(existing.map(statusChangeXml))
  return [...fresh.filter((c) => !have.has(statusChangeXml(c))), ...existing]
}

// ---- xml2js (the OCR editor keeps the teiHeader as parsed by xml2js, `explicitArray: false`) ----

type XmlNode = Record<string, unknown>

function isStatusChangeNode(n: unknown): boolean {
  return !!n && typeof n === 'object' && ((n as XmlNode).$ as XmlNode | undefined)?.type === STATUS_CHANGE_TYPE
}

/** The status records in an xml2js revisionDesc node, in file order. */
export function headerStatusChanges(revisionDesc: unknown): StatusChange[] {
  if (!revisionDesc || typeof revisionDesc !== 'object' || Array.isArray(revisionDesc)) return []
  const r = revisionDesc as XmlNode
  const lists = r.listChange === undefined ? [] : Array.isArray(r.listChange) ? r.listChange : [r.listChange]
  const pools = [r.change, ...lists.map((l) => (l && typeof l === 'object' ? (l as XmlNode).change : undefined))]
  const out: StatusChange[] = []
  for (const pool of pools) {
    const items = pool === undefined ? [] : Array.isArray(pool) ? pool : [pool]
    for (const hit of items.filter(isStatusChangeNode) as XmlNode[]) {
      const a = hit.$ as XmlNode
      const c = fromAttributes((n) => (typeof a[n] === 'string' ? (a[n] as string) : null))
      if (c) out.push(c)
    }
  }
  return out
}

/** The latest status record in an xml2js revisionDesc node, or null. */
export function headerStatusChange(revisionDesc: unknown): StatusChange | null {
  return headerStatusChanges(revisionDesc)[0] ?? null
}

/**
 * A copy of an xml2js revisionDesc node with the given records (newest first) put in front of its list. A record
 * the node already has is not added again, so putting the same change in twice (a save after a save) is harmless.
 */
export function withHeaderStatusChanges(revisionDesc: XmlNode, changes: readonly StatusChange[]): XmlNode {
  const have = new Set(headerStatusChanges(revisionDesc).map(statusChangeXml))
  const fresh = changes.filter((c) => !have.has(statusChangeXml(c)))
  if (fresh.length === 0) return revisionDesc
  const nodes: XmlNode[] = fresh.map((c) => ({ $: Object.fromEntries(attributes(c)) }))
  const prepend = (existing: unknown): unknown[] => [...nodes, ...(existing === undefined ? [] : Array.isArray(existing) ? existing : [existing])]
  const r = { ...revisionDesc }
  if (r.listChange !== undefined && !Array.isArray(r.listChange) && typeof r.listChange === 'object') {
    const l = { ...(r.listChange as XmlNode) }
    l.change = prepend(l.change)
    r.listChange = l
  } else if (r.listChange === undefined) {
    r.change = prepend(r.change)
  }
  // Several listChange: not touched (not written by this editor).
  return r
}

/** One record in front: `withHeaderStatusChanges` for a single change. */
export function withHeaderStatusChange(revisionDesc: XmlNode, change: StatusChange): XmlNode {
  return withHeaderStatusChanges(revisionDesc, [change])
}

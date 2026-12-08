// GE Editor TEI profile, versions 1 and 2: read a page file into a model and write it back.
//
// Version 1 is defined in ge_editor `docs/tei-profile.md`; the writer below
// produces the same text as ge_editor's `utils/tei/profile.ts` (buildProfileTei)
// and as Stage 2's `buildPageTei` (lib/books.ts) for a page without layers.
// Version 2 adds `seg[@type="label"]` (sign names vs transcribed text) and
// page-level baselines / typeset layout (`zone[@type="lines"]`,
// `tagsDecl/rendition#ts_page`) as specified in `docs/plans/genetic-baselines.md`.
//
// Safety rule (docs/plans/editor-modes.md, Stage 3): a page is editable only if
// writing the model back gives the same TEI as the file (compared in canonical
// form, so whitespace and attribute order do not matter) and line invariants
// hold (every word refers to one non-label sign, and a sign belongs to at most
// one line). Anything the model cannot hold — a comment, an extra element, an
// unexpected attribute — makes the page read-only, so saving can never drop it silently.

import { GITHUB_PERSON, githubPersonUri, readStatusChanges, statusChangeXml, type StatusChange } from '@/lib/status-change'
import { assignmentChangeXml, readAssignmentChanges, type AssignmentChange } from '@/lib/assignment-change'
import { DEFAULT_STATUSES, isDefaultStatuses, statusValue, type WorkflowStatus } from '@/lib/workflow-statuses'

export const PROFILE_IDENT = 'ge-editor-tei-profile'
export const PROFILE_VERSION = '1'
export const PROFILE_VERSION_V2 = '2'
export type GeProfileVersion = '1' | '2'
/**
 * A page status: an id of the repository's status list (`.tei-editor.json`, lib/workflow-statuses.ts).
 * A value read from a file can be any string, also one that is not in the list; it is kept as it is.
 */
export type GePageStatus = string

/**
 * Display status for a page: explicit `@status` when set. Otherwise, with the default list only, inferred
 * (`in-progress` when the page already has signs, `todo` when empty). With a list of the repository's own,
 * the inference would use ids it does not have, so the page is "not set" (null).
 */
export function effectivePageStatus(
  status: GePageStatus | undefined,
  signCount: number,
  statuses: readonly WorkflowStatus[] = DEFAULT_STATUSES,
): GePageStatus | null {
  if (status) return status
  if (!isDefaultStatuses(statuses)) return null
  return signCount > 0 ? 'in-progress' : 'todo'
}

const TEI_NS = 'http://www.tei-c.org/ns/1.0'
const XML_NS = 'http://www.w3.org/XML/1998/namespace'

export type GeShape =
  | { kind: 'rect'; ulx: number; uly: number; lrx: number; lry: number }
  | { kind: 'polygon' | 'polyline' | 'freehand'; points: [number, number][] }

export interface GeSign {
  /** xml:id, e.g. `z_abc`. */
  id: string
  shape: GeShape
  /** zone/seg text. */
  text: string
  /** True when `seg[@type="label"]` (a sign name, not transcribed text; profile v2). */
  isLabel?: boolean
  /** zone/@ana, e.g. witness sigla. */
  tags: string[]
  /** note[@corresp] right after the zone, in order. */
  notes: string[]
  /** zone/@corresp without "#": the layer the sign names itself, when it differs from where it is stored. */
  corresp?: string
}

export interface GeLayer {
  /** xml:id, e.g. `L_<id>`. */
  id: string
  /** @n */
  name: string
  /** CSS colour from tagsDecl/rendition, when the layer has one. */
  color?: string
  /** A layer present in the data but not in the editor's layer list (kept, not shown). */
  unlisted: boolean
  signs: GeSign[]
}

export interface GeLineWord {
  /** Sign xml:id (from `zone[@type="word"]/@corresp` without "#"). */
  signId: string
  /** Left edge of the typeset word in image pixels (`@ulx`). Absent = the sign's left edge. */
  ulx?: number
  /** Per-word font size in image pixels (`@style="font-size: <n>px"`). */
  fontSize?: number
}

export interface GeLine {
  /** xml:id, e.g. `ln_k3f9a2c1`. */
  id: string
  /** Line number shown to people (`@n`). */
  n: string
  /** `path[@type="baseline"]/@points`, in image pixels. */
  baseline: [number, number][]
  /** Per-line font size in image pixels (`@style="font-size: <n>px"`). */
  fontSize?: number
  /** Words on this line, in visual order. */
  words: GeLineWord[]
}

export interface GeLeafDimensions {
  /** Leaf width in mm (`dimensions[@type="leaf" @unit="mm"]/width`). */
  width: number
  /** Leaf height in mm (`dimensions[@type="leaf" @unit="mm"]/height`). */
  height: number
}

export interface GeMsDesc {
  repository?: string
  idno?: string
  dimensions?: GeLeafDimensions
}

export interface GePage {
  /** Profile version read from the file ('1' or '2'). Defaults to '1' unless v2 features are present. */
  profileVersion?: GeProfileVersion
  title: string
  authority: string
  idno: string
  sourceDesc: string
  /** Optional manuscript description and physical leaf dimensions (`sourceDesc/msDesc`). */
  msDesc?: GeMsDesc
  created?: string
  updated?: string
  /** GitHub login of who saved the page last (`change[@type="modified"]/@who`); absent when unknown (not signed in, older files). */
  updatedBy?: string
  /** Editorial workflow status from `revisionDesc/@status` (an id of the status list). */
  status?: GePageStatus
  /** The history of status changes, newest first (`revisionDesc/change[@type="status"]`, lib/status-change.ts). */
  statusChanges?: StatusChange[]
  /**
   * The history of assignments of this page, newest first (`revisionDesc/change[@type="assignment"]`,
   * lib/assignment-change.ts). Kept so a page round-trips; written by `setPageAssignments`, never by the editing screen.
   */
  assignmentChanges?: AssignmentChange[]
  /** facsimile/@sameAs: the book's IIIF manifest. */
  manifest?: string
  /** surface/@sameAs: the canvas. */
  canvas?: string
  graphic: string
  width: number
  height: number
  layers: GeLayer[]
  /** Page default typeset font size in image pixels (`tagsDecl/rendition#ts_page`). */
  typesetFontSize?: number
  /** Page-level baselines and typeset words (`zone[@type="lines"]`). */
  lines?: GeLine[]
}

export class GeProfileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GeProfileError'
  }
}

// ---------------------------------------------------------------- reading

const NUM = /-?\d+(?:\.\d+)?(?:e-?\d+)?/gi

const teiChildren = (el: Element, name?: string) =>
  Array.from(el.children).filter((c) => c.namespaceURI === TEI_NS && (!name || c.localName === name))

const first = (el: Element | null | undefined, name: string): Element | null =>
  el ? (teiChildren(el, name)[0] ?? null) : null

const xmlId = (el: Element) => el.getAttributeNS(XML_NS, 'id') ?? el.getAttribute('xml:id') ?? ''

const num = (el: Element, name: string) => {
  const v = el.getAttribute(name)
  const n = v === null || v.trim() === '' ? NaN : Number(v)
  if (!Number.isFinite(n)) throw new GeProfileError(`<${el.localName}> has no number in @${name}`)
  return n
}

function parsePoints(s: string): [number, number][] {
  const nums = (s.match(NUM) ?? []).map(Number)
  if (nums.length % 2 !== 0) throw new GeProfileError(`odd number of coordinates in @points`)
  const out: [number, number][] = []
  for (let i = 0; i < nums.length; i += 2) out.push([nums[i], nums[i + 1]])
  return out
}

function parseFontSize(s: string | null): number | undefined {
  if (!s) return undefined
  const m = s.trim().match(/^font-size:\s*(\d+(?:\.\d+)?)px$/)
  if (!m) return undefined
  const n = Number(m[1])
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function readSign(zone: Element): GeSign {
  const subtype = zone.getAttribute('subtype')
  let shape: GeShape
  if (!subtype) {
    shape = { kind: 'rect', ulx: num(zone, 'ulx'), uly: num(zone, 'uly'), lrx: num(zone, 'lrx'), lry: num(zone, 'lry') }
  } else if (subtype === 'polygon' || subtype === 'polyline' || subtype === 'freehand') {
    const path = first(zone, 'path')
    shape = { kind: subtype, points: parsePoints(path?.getAttribute('points') ?? '') }
  } else {
    throw new GeProfileError(`unknown sign subtype "${subtype}"`)
  }
  const seg = first(zone, 'seg')
  const isLabel = seg?.getAttribute('type') === 'label'
  const ana = zone.getAttribute('ana')
  const corresp = zone.getAttribute('corresp')
  return {
    id: xmlId(zone),
    shape,
    text: seg?.textContent ?? '',
    ...(isLabel ? { isLabel: true } : {}),
    tags: ana ? ana.split(/\s+/).filter(Boolean) : [],
    notes: [],
    corresp: corresp ? corresp.replace(/^#/, '') : undefined,
  }
}

function parsePositiveNum(text: string | null | undefined): number | undefined {
  if (!text) return undefined
  const n = Number(text.trim())
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function readMsDesc(el: Element | null): GeMsDesc | undefined {
  if (!el) return undefined
  const msId = first(el, 'msIdentifier')
  const repository = first(msId, 'repository')?.textContent ?? undefined
  const idno = first(msId, 'idno')?.textContent ?? undefined
  const dimsEl = first(first(first(first(first(el, 'physDesc'), 'objectDesc'), 'supportDesc'), 'extent'), 'dimensions')
  let dimensions: GeLeafDimensions | undefined
  if (dimsEl && dimsEl.getAttribute('type') === 'leaf' && dimsEl.getAttribute('unit') === 'mm') {
    const height = parsePositiveNum(first(dimsEl, 'height')?.textContent)
    const width = parsePositiveNum(first(dimsEl, 'width')?.textContent)
    if (height !== undefined && width !== undefined) dimensions = { width, height }
  }
  const out: GeMsDesc = {}
  if (repository !== undefined) out.repository = repository
  if (idno !== undefined) out.idno = idno
  if (dimensions) out.dimensions = dimensions
  return out
}

function msDescXml(ms: GeMsDesc): string {
  const parts: string[] = []
  if (ms.repository !== undefined || ms.idno !== undefined) {
    const idLines: string[] = []
    if (ms.repository !== undefined) idLines.push(`            <repository>${escText(ms.repository)}</repository>`)
    if (ms.idno !== undefined) idLines.push(`            <idno>${escText(ms.idno)}</idno>`)
    parts.push(`          <msIdentifier>\n${idLines.join('\n')}\n          </msIdentifier>`)
  }
  if (ms.dimensions) {
    parts.push(
      `          <physDesc>\n            <objectDesc>\n              <supportDesc>\n                <extent>\n                  <dimensions type="leaf" unit="mm">\n                    <height>${fmt(ms.dimensions.height)}</height>\n                    <width>${fmt(ms.dimensions.width)}</width>\n                  </dimensions>\n                </extent>\n              </supportDesc>\n            </objectDesc>\n          </physDesc>`,
    )
  }
  return parts.length > 0 ? `        <msDesc>\n${parts.join('\n')}\n        </msDesc>` : '        <msDesc/>'
}

function readLine(zone: Element): GeLine {
  const path = teiChildren(zone, 'path').find((p) => p.getAttribute('type') === 'baseline')
  const words: GeLineWord[] = []
  for (const child of teiChildren(zone, 'zone')) {
    if (child.getAttribute('type') !== 'word') continue
    const corresp = child.getAttribute('corresp') ?? ''
    const word: GeLineWord = { signId: corresp.replace(/^#/, '') }
    if (child.hasAttribute('ulx')) word.ulx = num(child, 'ulx')
    const fs = parseFontSize(child.getAttribute('style'))
    if (fs !== undefined) word.fontSize = fs
    words.push(word)
  }
  const line: GeLine = {
    id: xmlId(zone),
    n: zone.getAttribute('n') ?? '',
    baseline: path ? parsePoints(path.getAttribute('points') ?? '') : [],
    words,
  }
  const fs = parseFontSize(zone.getAttribute('style'))
  if (fs !== undefined) line.fontSize = fs
  return line
}

/**
 * Read a page in profile v1 or v2. Throws GeProfileError when the file is not a
 * profile file at all. A file that reads but does not round-trip (or breaks line
 * invariants) is reported by `openGePage`, not here.
 */
export function parseGePage(xml: string, parser: DOMParser = new DOMParser()): GePage {
  const doc = parser.parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new GeProfileError('the file is not well-formed XML')
  const tei = doc.documentElement
  if (tei.namespaceURI !== TEI_NS || tei.localName !== 'TEI') throw new GeProfileError('the root element is not TEI')

  const header = first(tei, 'teiHeader')
  const fileDesc = first(header, 'fileDesc')
  const app = Array.from(tei.getElementsByTagNameNS(TEI_NS, 'application')).find(
    (a) => a.getAttribute('ident') === PROFILE_IDENT,
  )
  if (!app) throw new GeProfileError('the file has no GE Editor TEI profile marker')
  const version = app.getAttribute('version')
  if (version !== PROFILE_VERSION && version !== PROFILE_VERSION_V2) {
    throw new GeProfileError(`profile version ${version} is not supported`)
  }

  const pub = first(fileDesc, 'publicationStmt')
  const colors = new Map<string, string>()
  let tsPageFontSize: number | undefined
  for (const r of Array.from(tei.getElementsByTagNameNS(TEI_NS, 'rendition'))) {
    const id = xmlId(r)
    if (id === 'ts_page') {
      tsPageFontSize = parseFontSize(r.textContent ?? '')
    } else {
      colors.set(id, (r.textContent ?? '').replace(/^\s*color:\s*/, ''))
    }
  }
  const revDesc = first(header, 'revisionDesc')
  const rawStatus = revDesc?.getAttribute('status')
  const status: GePageStatus | undefined = statusValue(rawStatus)
  const revisions = teiChildren(revDesc ?? tei, 'change')
  const statusChanges = readStatusChanges(revDesc)
  const assignmentChanges = readAssignmentChanges(revDesc)

  const facsimile = first(tei, 'facsimile')
  const surface = first(facsimile, 'surface')
  if (!surface) throw new GeProfileError('the file has no facsimile/surface')
  const graphic = first(surface, 'graphic')

  const layers: GeLayer[] = []
  let linesZone: Element | null = null
  for (const z of teiChildren(surface, 'zone')) {
    if (z.getAttribute('type') === 'lines') {
      if (!linesZone) linesZone = z
      // A second zone[@type='lines'] is left unmodelled; the round-trip check catches it.
      continue
    }
    const signs: GeSign[] = []
    for (const child of teiChildren(z)) {
      if (child.localName === 'zone') signs.push(readSign(child))
      else if (child.localName === 'note') {
        const last = signs[signs.length - 1]
        if (last && child.getAttribute('corresp') === `#${last.id}`) last.notes.push(child.textContent ?? '')
        // A note elsewhere is not modelled; the round-trip check will catch it.
      }
    }
    const rendition = z.getAttribute('rendition')
    layers.push({
      id: xmlId(z),
      name: z.getAttribute('n') ?? '',
      color: rendition ? colors.get(rendition.replace(/^#/, '')) : undefined,
      unlisted: z.getAttribute('subtype') === 'unlisted',
      signs,
    })
  }

  const lines = linesZone ? teiChildren(linesZone, 'zone').filter((c) => c.getAttribute('type') === 'line').map(readLine) : undefined
  const typesetFontSize = linesZone?.getAttribute('rendition') === '#ts_page' ? tsPageFontSize : undefined

  const sourceDescEl = first(fileDesc, 'sourceDesc')
  const msDesc = readMsDesc(first(sourceDescEl, 'msDesc'))

  const updatedBy = GITHUB_PERSON.exec(revisions.find((c) => c.getAttribute('type') === 'modified')?.getAttribute('who') ?? '')?.[1]

  return {
    profileVersion: version,
    title: first(first(fileDesc, 'titleStmt'), 'title')?.textContent ?? '',
    authority: first(pub, 'authority')?.textContent ?? '',
    idno: first(pub, 'idno')?.textContent ?? '',
    sourceDesc: first(sourceDescEl, 'p')?.textContent ?? '',
    ...(msDesc ? { msDesc } : {}),
    created: revisions.find((c) => c.getAttribute('type') === 'created')?.getAttribute('when') ?? undefined,
    updated: revisions.find((c) => c.getAttribute('type') === 'modified')?.getAttribute('when') ?? undefined,
    ...(updatedBy ? { updatedBy } : {}),
    ...(status ? { status } : {}),
    ...(statusChanges.length ? { statusChanges } : {}),
    ...(assignmentChanges.length ? { assignmentChanges } : {}),
    manifest: facsimile?.getAttribute('sameAs') ?? undefined,
    canvas: surface.getAttribute('sameAs') ?? undefined,
    graphic: graphic?.getAttribute('url') ?? '',
    width: num(surface, 'lrx'),
    height: num(surface, 'lry'),
    layers,
    ...(typesetFontSize !== undefined ? { typesetFontSize } : {}),
    ...(lines && lines.length > 0 ? { lines } : {}),
  }
}

// ---------------------------------------------------------------- writing

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;')
    .replace(/\t/g, '&#9;')
const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const fmt = (n: number) => String(n)

function signXml(sign: GeSign, ind: string): string {
  const s = sign.shape
  const a: string[] = ['type="sign"']
  if (s.kind !== 'rect') a.push(`subtype="${s.kind}"`)
  a.push(`xml:id="${esc(sign.id)}"`)
  if (s.kind === 'rect') a.push(`ulx="${fmt(s.ulx)}"`, `uly="${fmt(s.uly)}"`, `lrx="${fmt(s.lrx)}"`, `lry="${fmt(s.lry)}"`)
  if (sign.tags.length > 0) a.push(`ana="${esc(sign.tags.join(' '))}"`)
  if (sign.corresp) a.push(`corresp="#${esc(sign.corresp)}"`)
  const lines = [`${ind}<zone ${a.join(' ')}>`]
  if (s.kind !== 'rect') lines.push(`${ind}  <path points="${s.points.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(' ')}"/>`)
  lines.push(`${ind}  <seg${sign.isLabel ? ' type="label"' : ''}>${escText(sign.text)}</seg>`, `${ind}</zone>`)
  for (const n of sign.notes) lines.push(`${ind}<note corresp="#${esc(sign.id)}">${escText(n)}</note>`)
  return lines.join('\n')
}

function lineXml(line: GeLine, ind: string): string {
  const a = ['type="line"', `xml:id="${esc(line.id)}"`, `n="${esc(line.n)}"`]
  if (line.fontSize !== undefined) a.push(`style="font-size: ${fmt(line.fontSize)}px"`)
  const body = [`${ind}  <path type="baseline" points="${line.baseline.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(' ')}"/>`]
  for (const w of line.words) {
    const wa = ['type="word"', `corresp="#${esc(w.signId)}"`]
    if (w.ulx !== undefined) wa.push(`ulx="${fmt(w.ulx)}"`)
    if (w.fontSize !== undefined) wa.push(`style="font-size: ${fmt(w.fontSize)}px"`)
    body.push(`${ind}  <zone ${wa.join(' ')}/>`)
  }
  return `${ind}<zone ${a.join(' ')}>\n${body.join('\n')}\n${ind}</zone>`
}

/** Write a page in profile v1 or v2 (promotes to v2 when v2 features are present). */
export function serializeGePage(p: GePage): string {
  const hasLines = Boolean(p.lines && p.lines.length > 0)
  const hasLabels = p.layers.some((l) => l.signs.some((s) => s.isLabel))
  const version: GeProfileVersion = hasLines || hasLabels ? PROFILE_VERSION_V2 : (p.profileVersion ?? PROFILE_VERSION)

  const renditions: string[] = []
  const changes: string[] = []
  const zones: string[] = []
  for (const layer of p.layers) {
    const lid = layer.id
    const la: string[] = ['type="layer"']
    if (layer.unlisted) la.push('subtype="unlisted"')
    la.push(`xml:id="${esc(lid)}"`, `n="${esc(layer.name)}"`, `change="#ch_${esc(lid)}"`)
    if (layer.color) {
      renditions.push(`        <rendition xml:id="r_${esc(lid)}" scheme="css">color: ${escText(layer.color)}</rendition>`)
      la.push(`rendition="#r_${esc(lid)}"`)
    }
    changes.push(`          <change xml:id="ch_${esc(lid)}" n="${esc(layer.name)}"/>`)
    zones.push(
      layer.signs.length === 0
        ? `      <zone ${la.join(' ')}/>`
        : `      <zone ${la.join(' ')}>\n${layer.signs.map((s) => signXml(s, '        ')).join('\n')}\n      </zone>`,
    )
  }
  if (hasLines && p.lines) {
    const linesAttrs = ['type="lines"']
    if (p.typesetFontSize !== undefined) {
      renditions.push(`        <rendition xml:id="ts_page" scheme="css">font-size: ${fmt(p.typesetFontSize)}px</rendition>`)
      linesAttrs.push('rendition="#ts_page"')
    }
    zones.push(`      <zone ${linesAttrs.join(' ')}>\n${p.lines.map((ln) => lineXml(ln, '        ')).join('\n')}\n      </zone>`)
  }
  const rev: string[] = []
  // Status and assignment changes share one list, newest first (ties: the status first), as they are inserted.
  const workflow = [
    ...(p.statusChanges ?? []).map((c) => ({ when: c.when, xml: statusChangeXml(c) })),
    ...(p.assignmentChanges ?? []).map((c) => ({ when: c.when, xml: assignmentChangeXml(c) })),
  ]
  if (p.assignmentChanges?.length) workflow.sort((a, b) => (a.when < b.when ? 1 : a.when > b.when ? -1 : 0))
  for (const c of workflow) rev.push(`      ${c.xml}`)
  if (p.created) rev.push(`      <change type="created" when="${esc(p.created)}"/>`)
  if (p.updated) rev.push(`      <change type="modified" when="${esc(p.updated)}"${p.updatedBy ? ` who="${esc(githubPersonUri(p.updatedBy))}"` : ''}/>`)
  const revStatusAttr = p.status ? ` status="${esc(p.status)}"` : ''
  const revisionDesc = rev.length
    ? `\n    <revisionDesc${revStatusAttr}>\n${rev.join('\n')}\n    </revisionDesc>`
    : p.status
      ? `\n    <revisionDesc${revStatusAttr}/>`
      : ''
  // An empty listChange is not valid TEI, so profileDesc waits for the first layer.
  const profileDesc = changes.length
    ? `\n    <profileDesc>\n      <creation>\n        <listChange ordered="true">\n${changes.join('\n')}\n        </listChange>\n      </creation>\n    </profileDesc>`
    : ''
  const facsAttr = p.manifest ? ` sameAs="${esc(p.manifest)}"` : ''
  const surfaceAttr = p.canvas ? ` sameAs="${esc(p.canvas)}"` : ''

  const sourceParts: string[] = []
  if (p.sourceDesc || !p.msDesc) sourceParts.push(`        <p>${escText(p.sourceDesc)}</p>`)
  if (p.msDesc) sourceParts.push(msDescXml(p.msDesc))
  const sourceDescBody = sourceParts.join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>${escText(p.title)}</title>
      </titleStmt>
      <publicationStmt>
        <authority>${escText(p.authority)}</authority>
        <idno type="ge-editor">${escText(p.idno)}</idno>
      </publicationStmt>
      <sourceDesc>
${sourceDescBody}
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="${PROFILE_IDENT}" version="${version}">
          <label>GE Editor TEI profile</label>
        </application>
      </appInfo>${renditions.length ? `\n      <tagsDecl>\n${renditions.join('\n')}\n      </tagsDecl>` : ''}
    </encodingDesc>${profileDesc}${revisionDesc}
  </teiHeader>
  <facsimile${facsAttr}>
    <surface ulx="0" uly="0" lrx="${fmt(p.width)}" lry="${fmt(p.height)}"${surfaceAttr}>
      <graphic url="${esc(p.graphic)}"/>${zones.length ? `\n${zones.join('\n')}` : ''}
    </surface>
  </facsimile>
</TEI>
`
}

// ---------------------------------------------------------------- round-trip check

/**
 * The document as lines of a canonical form: one line per element (path,
 * attributes sorted), one per non-blank text node, and one per comment or
 * processing instruction (so those are never lost silently). Whitespace-only
 * text between elements is ignored.
 */
export function canonicalLines(xml: string, parser: DOMParser = new DOMParser()): string[] {
  const doc = parser.parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new GeProfileError('the file is not well-formed XML')
  const out: string[] = []
  const walk = (node: Node, path: string) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 1) {
        const el = child as Element
        const name = `{${el.namespaceURI ?? ''}}${el.localName}`
        const attrs = Array.from(el.attributes)
          .filter((a) => a.name !== 'xmlns' && !a.name.startsWith('xmlns:'))
          .map((a) => `${a.namespaceURI ? `{${a.namespaceURI}}` : ''}${a.localName}=${JSON.stringify(a.value)}`)
          .sort()
        const p = `${path}/${el.localName}`
        out.push(`${p} ${name} ${attrs.join(' ')}`.trimEnd())
        walk(el, p)
      } else if (child.nodeType === 3 || child.nodeType === 4) {
        const text = child.nodeValue ?? ''
        if (text.trim()) out.push(`${path}#text ${JSON.stringify(text)}`)
      } else if (child.nodeType === 8) {
        out.push(`${path}#comment ${JSON.stringify(child.nodeValue)}`)
      } else if (child.nodeType === 7) {
        const pi = child as ProcessingInstruction
        out.push(`${path}#pi ${pi.target} ${JSON.stringify(pi.data)}`)
      }
    }
  }
  walk(doc, '')
  return out
}

export interface RoundTripDifference {
  /** 0-based line in the canonical form. */
  index: number
  file?: string
  written?: string
}

/** The first place where the two documents differ in canonical form, or null. */
export function firstDifference(a: string, b: string, parser?: DOMParser): RoundTripDifference | null {
  const la = canonicalLines(a, parser)
  const lb = canonicalLines(b, parser)
  const n = Math.max(la.length, lb.length)
  for (let i = 0; i < n; i++) if (la[i] !== lb[i]) return { index: i, file: la[i], written: lb[i] }
  return null
}

export type OpenedGePage =
  | { ok: true; page: GePage; editable: true }
  | { ok: true; page: GePage; editable: false; difference: RoundTripDifference }
  | { ok: false; error: string }

/**
 * Check profile v2 line invariants:
 * - each line has a unique non-empty id and at least two baseline points;
 * - each word refers to an existing non-label sign;
 * - a sign belongs to at most one line (and appears at most once).
 * Returns a RoundTripDifference describing the first violation, or null.
 */
export function validateGeLines(page: GePage): RoundTripDifference | null {
  const lines = page.lines
  if (!lines || lines.length === 0) return null
  const signsById = new Map<string, GeSign>()
  const usedIds = new Set<string>(['ts_page'])
  for (const layer of page.layers) {
    usedIds.add(layer.id)
    usedIds.add(`ch_${layer.id}`)
    if (layer.color) usedIds.add(`r_${layer.id}`)
    for (const sign of layer.signs) {
      usedIds.add(sign.id)
      signsById.set(sign.id, sign)
    }
  }
  const seenSigns = new Set<string>()
  for (const line of lines) {
    if (!line.id) {
      return { index: -1, file: 'line zone has no xml:id', written: 'every line needs a unique xml:id' }
    }
    if (usedIds.has(line.id)) {
      return { index: -1, file: `duplicate xml:id "${line.id}"`, written: 'every line xml:id must be unique on the page' }
    }
    usedIds.add(line.id)
    if (line.baseline.length < 2) {
      return { index: -1, file: `line "${line.id}" baseline has ${line.baseline.length} point(s)`, written: 'at least two baseline points' }
    }
    for (const w of line.words) {
      const sign = signsById.get(w.signId)
      if (!sign) {
        return { index: -1, file: `word corresp="#${w.signId}" in line "${line.id}" does not match any sign`, written: 'corresp must point to an existing sign' }
      }
      if (sign.isLabel) {
        return { index: -1, file: `word corresp="#${w.signId}" in line "${line.id}" points to a label sign`, written: 'label signs cannot belong to a line' }
      }
      if (seenSigns.has(w.signId)) {
        return { index: -1, file: `sign "${w.signId}" appears in more than one line entry`, written: 'each sign may belong to at most one line' }
      }
      seenSigns.add(w.signId)
    }
  }
  return null
}

/**
 * Open a page file. `editable` is true only when writing the model back gives
 * the same document and all line invariants hold; otherwise the page can be
 * shown but must not be saved.
 */
export function openGePage(xml: string, parser: DOMParser = new DOMParser()): OpenedGePage {
  let page: GePage
  try {
    page = parseGePage(xml, parser)
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  const difference = firstDifference(xml, serializeGePage(page), parser) ?? validateGeLines(page)
  return difference ? { ok: true, page, editable: false, difference } : { ok: true, page, editable: true }
}

// ---------------------------------------------------------------- helpers for display

/** Bounding box of a shape, in image pixels. */
export function shapeBounds(s: GeShape): { x: number; y: number; w: number; h: number } {
  if (s.kind === 'rect') return { x: s.ulx, y: s.uly, w: s.lrx - s.ulx, h: s.lry - s.uly }
  if (s.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 }
  const xs = s.points.map((p) => p[0])
  const ys = s.points.map((p) => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

// GE Editor TEI profile, version 1: read a page file into a model and write it back.
//
// The profile is defined in ge_editor `docs/tei-profile.md`; the writer below
// produces the same text as ge_editor's `utils/tei/profile.ts` (buildProfileTei)
// and as Stage 2's `buildPageTei` (lib/books.ts) for a page without layers.
//
// Safety rule (docs/plans/editor-modes.md, Stage 3): a page is editable only if
// writing the model back gives the same TEI as the file (compared in canonical
// form, so whitespace and attribute order do not matter). Anything the model
// cannot hold — a comment, an extra element, an unexpected attribute — makes the
// page read-only, so saving can never drop it silently.

export const PROFILE_IDENT = 'ge-editor-tei-profile'
export const PROFILE_VERSION = '1'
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

export interface GePage {
  title: string
  authority: string
  idno: string
  sourceDesc: string
  created?: string
  updated?: string
  /** facsimile/@sameAs: the book's IIIF manifest. */
  manifest?: string
  /** surface/@sameAs: the canvas. */
  canvas?: string
  graphic: string
  width: number
  height: number
  layers: GeLayer[]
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
  const n = v === null ? NaN : Number(v)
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
  const ana = zone.getAttribute('ana')
  const corresp = zone.getAttribute('corresp')
  return {
    id: xmlId(zone),
    shape,
    text: first(zone, 'seg')?.textContent ?? '',
    tags: ana ? ana.split(/\s+/).filter(Boolean) : [],
    notes: [],
    corresp: corresp ? corresp.replace(/^#/, '') : undefined,
  }
}

/**
 * Read a page in profile v1. Throws GeProfileError when the file is not a
 * profile file at all. A file that reads but does not round-trip is reported by
 * `openGePage`, not here.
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
  if (app.getAttribute('version') !== PROFILE_VERSION) {
    throw new GeProfileError(`profile version ${app.getAttribute('version')} is not supported`)
  }

  const pub = first(fileDesc, 'publicationStmt')
  const colors = new Map<string, string>()
  for (const r of Array.from(tei.getElementsByTagNameNS(TEI_NS, 'rendition'))) {
    colors.set(xmlId(r), (r.textContent ?? '').replace(/^\s*color:\s*/, ''))
  }
  const revisions = teiChildren(first(header, 'revisionDesc') ?? tei, 'change')

  const facsimile = first(tei, 'facsimile')
  const surface = first(facsimile, 'surface')
  if (!surface) throw new GeProfileError('the file has no facsimile/surface')
  const graphic = first(surface, 'graphic')

  const layers: GeLayer[] = teiChildren(surface, 'zone').map((lz) => {
    const signs: GeSign[] = []
    for (const child of teiChildren(lz)) {
      if (child.localName === 'zone') signs.push(readSign(child))
      else if (child.localName === 'note') {
        const last = signs[signs.length - 1]
        if (last && child.getAttribute('corresp') === `#${last.id}`) last.notes.push(child.textContent ?? '')
        // A note elsewhere is not modelled; the round-trip check will catch it.
      }
    }
    const rendition = lz.getAttribute('rendition')
    return {
      id: xmlId(lz),
      name: lz.getAttribute('n') ?? '',
      color: rendition ? colors.get(rendition.replace(/^#/, '')) : undefined,
      unlisted: lz.getAttribute('subtype') === 'unlisted',
      signs,
    }
  })

  return {
    title: first(first(fileDesc, 'titleStmt'), 'title')?.textContent ?? '',
    authority: first(pub, 'authority')?.textContent ?? '',
    idno: first(pub, 'idno')?.textContent ?? '',
    sourceDesc: first(first(fileDesc, 'sourceDesc'), 'p')?.textContent ?? '',
    created: revisions.find((c) => c.getAttribute('type') === 'created')?.getAttribute('when') ?? undefined,
    updated: revisions.find((c) => c.getAttribute('type') === 'modified')?.getAttribute('when') ?? undefined,
    manifest: facsimile?.getAttribute('sameAs') ?? undefined,
    canvas: surface.getAttribute('sameAs') ?? undefined,
    graphic: graphic?.getAttribute('url') ?? '',
    width: num(surface, 'lrx'),
    height: num(surface, 'lry'),
    layers,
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
  lines.push(`${ind}  <seg>${escText(sign.text)}</seg>`, `${ind}</zone>`)
  for (const n of sign.notes) lines.push(`${ind}<note corresp="#${esc(sign.id)}">${escText(n)}</note>`)
  return lines.join('\n')
}

/** Write a page in profile v1 (same layout as ge_editor's buildProfileTei). */
export function serializeGePage(p: GePage): string {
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
  const rev: string[] = []
  if (p.created) rev.push(`      <change type="created" when="${esc(p.created)}"/>`)
  if (p.updated) rev.push(`      <change type="modified" when="${esc(p.updated)}"/>`)
  // An empty listChange is not valid TEI, so profileDesc waits for the first layer.
  const profileDesc = changes.length
    ? `\n    <profileDesc>\n      <creation>\n        <listChange ordered="true">\n${changes.join('\n')}\n        </listChange>\n      </creation>\n    </profileDesc>`
    : ''
  const facsAttr = p.manifest ? ` sameAs="${esc(p.manifest)}"` : ''
  const surfaceAttr = p.canvas ? ` sameAs="${esc(p.canvas)}"` : ''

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
        <p>${escText(p.sourceDesc)}</p>
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="${PROFILE_IDENT}" version="${PROFILE_VERSION}">
          <label>GE Editor TEI profile</label>
        </application>
      </appInfo>${renditions.length ? `\n      <tagsDecl>\n${renditions.join('\n')}\n      </tagsDecl>` : ''}
    </encodingDesc>${profileDesc}${rev.length ? `\n    <revisionDesc>\n${rev.join('\n')}\n    </revisionDesc>` : ''}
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
 * Open a page file. `editable` is true only when writing the model back gives
 * the same document; otherwise the page can be shown but must not be saved.
 */
export function openGePage(xml: string, parser: DOMParser = new DOMParser()): OpenedGePage {
  let page: GePage
  try {
    page = parseGePage(xml, parser)
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  const difference = firstDifference(xml, serializeGePage(page), parser)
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

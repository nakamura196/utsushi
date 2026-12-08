// Books and pages for book-based modes (docs/plans/editor-modes.md, Stage 2).
//
// Layout in the repository:
//   <book>/book.json          title, holder, shelfmark, optional IIIF manifest, page order
//   <book>/<page>.xml         one TEI file per page (GE Editor TEI profile, version 1)
//   <book>/images/<page>.jpg  only for uploaded images
//
// Everything here is pure (no network, no DOM) so it can be tested directly.
// GitHub reads and writes are in lib/book-store.ts.

import type { ErrorText } from '@/lib/error-text'
import { effectivePageStatus, type GePageStatus } from '@/lib/ge-profile'
import { DEFAULT_STATUSES, finishedCount, finishedPercent, statusValue, tallyStatuses, type StatusTally, type WorkflowStatus } from '@/lib/workflow-statuses'
import { GITHUB_PERSON, readStatusChanges, type StatusChange } from '@/lib/status-change'
import { currentAssignee, readAssignmentChanges } from '@/lib/assignment-change'

export const BOOK_FILE = 'book.json'
export const IMAGES_DIR = 'images'

/** Book folder and page names: lower case, digits, `.`, `_`, `-`. Safe on case-insensitive disks. */
export const NAME_PATTERN = /^[a-z0-9][a-z0-9._-]*$/
const NAME_MAX = 80

export interface BookDimensions {
  width: number
  height: number
  unit: 'mm'
}

export interface BookMeta {
  title: string
  holder?: string
  shelfmark?: string
  /** IIIF Presentation manifest of the whole book, when the holder publishes one. */
  manifest?: string
  /** Optional physical leaf dimensions in mm shared by pages of this book. */
  dimensions?: BookDimensions
  /** Page names (file names without `.xml`) in reading order. */
  pages: string[]
}

export class BookFormatError extends Error {
  constructor(
    message: string,
    readonly text?: ErrorText,
  ) {
    super(message)
    this.name = 'BookFormatError'
  }
}

export function isValidName(name: string): boolean {
  return name.length <= NAME_MAX && NAME_PATTERN.test(name) && !name.includes('..')
}

const optionalString = (data: Record<string, unknown>, key: string): string | undefined => {
  const v = data[key]
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v !== 'string') throw new BookFormatError(`"${key}" in ${BOOK_FILE} must be a string`, { key: 'bookFieldNotString', values: { key } })
  return v
}

/**
 * Parse book.json. Keys this version does not know are kept in `extra` so a
 * rewrite (adding a page) does not drop them.
 */
export function parseBook(text: string): { meta: BookMeta; extra: Record<string, unknown> } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new BookFormatError(`${BOOK_FILE} is not valid JSON`, { key: 'bookNotJson' })
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new BookFormatError(`${BOOK_FILE} must be a JSON object`, { key: 'bookNotObject' })
  }
  const obj = data as Record<string, unknown>
  const title = obj.title
  if (typeof title !== 'string' || title.trim() === '') {
    throw new BookFormatError(`${BOOK_FILE} has no "title"`, { key: 'bookNoTitle' })
  }
  const pages = obj.pages ?? []
  if (!Array.isArray(pages) || pages.some((p) => typeof p !== 'string' || !isValidName(p))) {
    throw new BookFormatError(`"pages" in ${BOOK_FILE} must be a list of page names`, { key: 'bookPagesNotList' })
  }
  const meta: BookMeta = { title, pages: pages as string[] }
  const holder = optionalString(obj, 'holder')
  const shelfmark = optionalString(obj, 'shelfmark')
  const manifest = optionalString(obj, 'manifest')
  if (holder) meta.holder = holder
  if (shelfmark) meta.shelfmark = shelfmark
  if (manifest) meta.manifest = manifest
  if (obj.dimensions !== undefined && obj.dimensions !== null) {
    if (typeof obj.dimensions !== 'object' || Array.isArray(obj.dimensions)) {
      throw new BookFormatError(`"dimensions" in ${BOOK_FILE} must be an object`, { key: 'bookNotObject' })
    }
    const d = obj.dimensions as Record<string, unknown>
    const width = Number(d.width)
    const height = Number(d.height)
    const unit = d.unit === undefined ? 'mm' : d.unit
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0 || unit !== 'mm') {
      throw new BookFormatError(`"dimensions" in ${BOOK_FILE} must have positive width/height in mm`)
    }
    meta.dimensions = { width, height, unit: 'mm' }
  }
  const extra: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (!['title', 'holder', 'shelfmark', 'manifest', 'dimensions', 'pages'].includes(k)) extra[k] = v
  }
  return { meta, extra }
}

export function serializeBook(meta: BookMeta, extra: Record<string, unknown> = {}): string {
  const out: Record<string, unknown> = { title: meta.title }
  if (meta.holder) out.holder = meta.holder
  if (meta.shelfmark) out.shelfmark = meta.shelfmark
  if (meta.manifest) out.manifest = meta.manifest
  if (meta.dimensions) out.dimensions = meta.dimensions
  Object.assign(out, extra)
  out.pages = meta.pages
  return `${JSON.stringify(out, null, 2)}\n`
}

/** A suggested folder or page name from free text ("Ms. fr. 225" → "ms-fr-225", "f. 1r" → "f-1r"). */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/[-.]{2,}/g, '-')
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .slice(0, NAME_MAX)
}

/** `base`, or `base-2`, `base-3`, … whichever is not in `taken`. Adds the result to `taken`. */
export function uniqueName(base: string, taken: Set<string>): string {
  let name = base
  for (let k = 2; taken.has(name); k++) name = `${base}-${k}`
  taken.add(name)
  return name
}

export const pagePath = (book: string, page: string) => `${book}/${page}.xml`
export const uploadedImagePath = (book: string, page: string) => `${book}/${IMAGES_DIR}/${page}.jpg`
/** The TEI file sits in the book folder, so an uploaded image is referenced relative to it. */
export const uploadedImageRef = (page: string) => `${IMAGES_DIR}/${page}.jpg`

// ---------------------------------------------------------------- IIIF

export interface ManifestCanvas {
  /** Canvas URI. */
  id: string
  label: string
  /** Size of the image (pixels). Falls back to the canvas size. */
  width: number
  height: number
  /** The image as the manifest gives it (whole page). */
  imageUrl: string
  /** IIIF Image API service, when there is one (needed to cut a region). */
  service?: { id: string; version: 2 | 3 }
  thumbnail?: string
}

export interface ParsedManifest {
  id: string
  label: string
  canvases: ManifestCanvas[]
}

type Json = Record<string, unknown>
const asObj = (v: unknown): Json | undefined =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : undefined
const first = (v: unknown): unknown => (Array.isArray(v) ? v[0] : v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0)

/** IIIF label in either version: "x", [{"@value": "x"}], {"en": ["x"]}. */
export function labelText(label: unknown): string {
  if (typeof label === 'string') return label
  if (Array.isArray(label)) return label.map(labelText).filter(Boolean).join(' ')
  const o = asObj(label)
  if (!o) return ''
  if ('@value' in o) return str(o['@value'])
  const lists = Object.values(o).filter(Array.isArray) as unknown[][]
  return lists.length ? lists[0].map(labelText).join(' ') : ''
}

function serviceOf(resource: Json | undefined): ManifestCanvas['service'] {
  if (!resource) return undefined
  const services = Array.isArray(resource.service) ? resource.service : [resource.service]
  for (const s of services) {
    const o = asObj(s)
    if (!o) continue
    const id = str(o.id) || str(o['@id'])
    if (!id) continue
    const type = str(o.type) || str(o['@type'])
    const profile = JSON.stringify(o.profile ?? '')
    const context = str(o['@context'])
    const version = type === 'ImageService3' || context.includes('image/3') || profile.includes('image/3') ? 3 : 2
    return { id: id.replace(/\/+$/, '').replace(/\/info\.json$/, ''), version }
  }
  return undefined
}

function thumbnailOf(v: unknown): string | undefined {
  const t = asObj(first(v))
  if (t) return str(t.id) || str(t['@id']) || undefined
  return typeof v === 'string' ? v : undefined
}

/** Read a IIIF Presentation 2 or 3 manifest. Canvases without an image are left out. */
export function parseManifest(data: unknown): ParsedManifest {
  const m = asObj(data)
  if (!m) throw new BookFormatError('The manifest is not a JSON object', { key: 'manifestNotObject' })
  const id = str(m.id) || str(m['@id'])
  const label = labelText(m.label)
  const canvases: ManifestCanvas[] = []

  if (Array.isArray(m.items)) {
    // Presentation 3: items[] canvases → items[0] page → items[0] annotation → body
    for (const c of m.items) {
      const canvas = asObj(c)
      if (!canvas || str(canvas.type) !== 'Canvas') continue
      const page = asObj(first(canvas.items))
      const anno = asObj(first(page?.items))
      const body = asObj(first(anno?.body))
      const imageUrl = str(body?.id)
      if (!imageUrl) continue
      canvases.push({
        id: str(canvas.id),
        label: labelText(canvas.label),
        width: num(body?.width) || num(canvas.width),
        height: num(body?.height) || num(canvas.height),
        imageUrl,
        service: serviceOf(body),
        thumbnail: thumbnailOf(canvas.thumbnail),
      })
    }
  } else {
    // Presentation 2: sequences[0].canvases[] → images[0].resource
    const seq = asObj(first(m.sequences))
    for (const c of Array.isArray(seq?.canvases) ? seq.canvases : []) {
      const canvas = asObj(c)
      if (!canvas) continue
      const resource = asObj(asObj(first(canvas.images))?.resource)
      const imageUrl = str(resource?.['@id']) || str(resource?.id)
      if (!imageUrl) continue
      canvases.push({
        id: str(canvas['@id']) || str(canvas.id),
        label: labelText(canvas.label),
        width: num(resource?.width) || num(canvas.width),
        height: num(resource?.height) || num(canvas.height),
        imageUrl,
        service: serviceOf(resource),
        thumbnail: thumbnailOf(canvas.thumbnail),
      })
    }
  }
  return { id, label, canvases }
}

/** Which part of a canvas image becomes the page. Spreads are cut into halves. */
export type CanvasPart = 'whole' | 'left' | 'right'

export interface Region {
  x: number
  y: number
  w: number
  h: number
}

export function partRegion(part: CanvasPart, width: number, height: number): Region | null {
  if (part === 'whole') return null
  const half = Math.floor(width / 2)
  return part === 'left' ? { x: 0, y: 0, w: half, h: height } : { x: half, y: 0, w: width - half, h: height }
}

/** Image API URL for a region (or the whole image) at full size. */
export function iiifImageUrl(service: NonNullable<ManifestCanvas['service']>, region: Region | null): string {
  const r = region ? `${region.x},${region.y},${region.w},${region.h}` : 'full'
  const size = service.version === 3 ? 'max' : 'full'
  return `${service.id}/${r}/${size}/0/default.jpg`
}

export function canvasThumbnail(canvas: ManifestCanvas): string {
  if (canvas.service) return `${canvas.service.id}/full/!200,200/0/default.jpg`
  return canvas.thumbnail || canvas.imageUrl
}

/**
 * A small version of an image URL for lists. IIIF Image API URLs
 * (…/{region}/{size}/{rotation}/{quality}.{format}) get a small size;
 * anything else is returned unchanged.
 */
export function thumbnailFromImageUrl(url: string, px = 200): string {
  const m = url.match(/^(.+)\/([^/]+)\/([^/]+)\/(!?\d+(?:\.\d+)?)\/([a-z]+\.(?:jpg|png|webp|tif|gif))(\?.*)?$/i)
  if (!m) return url
  const [, base, region, size, rotation, quality] = m
  const looksLikeRegion = region === 'full' || region === 'square' || /^(pct:)?[\d.]+,[\d.]+,[\d.]+,[\d.]+$/.test(region)
  const looksLikeSize = /^(full|max|\^?!?\d*,\d*|\^?max|pct:[\d.]+)$/.test(size)
  if (!looksLikeRegion || !looksLikeSize) return url
  return `${base}/${region}/!${px},${px}/${rotation}/${quality}`
}

/**
 * What to show as a page's name in the book view. Page titles are written as
 * "<book title>, <label>" (buildPageTei), and halves end in " (left)" / " (right)".
 * The book title is dropped (the book is already on screen) and the half is
 * returned separately so the interface can say it in its own language.
 */
export function pageDisplay(
  title: string | undefined,
  bookTitle: string,
  name: string,
): { label: string; side?: 'left' | 'right' } {
  let label = (title ?? '').trim()
  const prefix = `${bookTitle}, `
  if (bookTitle && label.startsWith(prefix)) label = label.slice(prefix.length)
  let side: 'left' | 'right' | undefined
  const m = label.match(/^(.*?)\s*\((left|right)\)$/)
  if (m) {
    label = m[1]
    side = m[2] as 'left' | 'right'
  }
  return { label: label || name, side }
}

// ---------------------------------------------------------------- page TEI

export interface NewPage {
  /** Page name; the file is `<book>/<name>.xml`. */
  name: string
  /** Shown as the page's title, e.g. the canvas label "f. 1r". */
  label: string
  /** facsimile/surface/graphic/@url: a IIIF image or region URL, a plain image URL, or `images/<name>.jpg`. */
  graphic: string
  width: number
  height: number
  /** Canvas URI, only when the page comes from a manifest. */
  canvas?: string
  manifest?: string
}

const escAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * An empty page in GE Editor TEI profile version 1 (ge_editor docs/tei-profile.md):
 * no layers yet. Additions to the profile, both optional:
 *   facsimile/@sameAs = the book's IIIF manifest, surface/@sameAs = the canvas.
 * `profileDesc` is left out because `listChange` may not be empty; the genetic
 * editor adds it with the first layer.
 */
export function buildPageTei(
  book: { name: string; title: string; authority?: string },
  page: NewPage,
  now: Date = new Date(),
): string {
  const when = now.toISOString().replace(/\.\d{3}Z$/, 'Z')
  const title = page.label ? `${book.title}, ${page.label}` : `${book.title}, ${page.name}`
  const facsAttr = page.manifest ? ` sameAs="${escAttr(page.manifest)}"` : ''
  const surfaceAttr = page.canvas ? ` sameAs="${escAttr(page.canvas)}"` : ''
  return `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>${escText(title)}</title>
      </titleStmt>
      <publicationStmt>
        <authority>${escText(book.authority ?? 'GE Editor')}</authority>
        <idno type="ge-editor">${escText(`${book.name}/${page.name}`)}</idno>
      </publicationStmt>
      <sourceDesc>
        <p>Transcribed in GE Editor.</p>
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="ge-editor-tei-profile" version="1">
          <label>GE Editor TEI profile</label>
        </application>
      </appInfo>
    </encodingDesc>
    <revisionDesc>
      <change type="created" when="${when}"/>
    </revisionDesc>
  </teiHeader>
  <facsimile${facsAttr}>
    <surface ulx="0" uly="0" lrx="${page.width}" lry="${page.height}"${surfaceAttr}>
      <graphic url="${escAttr(page.graphic)}"/>
    </surface>
  </facsimile>
</TEI>
`
}

/** What the book view needs from a page TEI: its image, canvas, title, status, and counts. */
export interface PageSummary {
  graphic?: string
  canvas?: string
  title?: string
  /** Explicit status from `revisionDesc/@status`, when set. */
  status?: GePageStatus
  /** Who last changed the status, and when (lib/status-change.ts). */
  statusChange?: StatusChange
  /** All status changes, newest first. */
  statusChanges?: StatusChange[]
  /** When the page was last saved in the editor, and by whom (`change[@type="modified"]`; `by` absent when unrecorded). */
  lastSave?: { at: string; by?: string }
  /** The current assignee of the page (login or free text), when there is one (Stage 5a). */
  assignee?: string
  /** Non-label sign zones (words) in listed layers. */
  wordCount?: number
  /** Total sign zones (including labels) in listed layers. */
  signCount?: number
  /** Baselines in `zone[@type="lines"]`. */
  lineCount?: number
  /** Listed layer zones (`zone[@type="layer"]` without `subtype="unlisted"`). */
  layerCount?: number
}

export interface ProgressCounts extends StatusTally {
  /** Pages in the last status of the list. */
  finished: number
  /** Integer percentage (0–100) of `finished / total`. */
  percent: number
}

/** Tally page progress from a list of effective statuses (null = not set), against the status list. */
export function countProgress(statuses: (GePageStatus | null)[], list: readonly WorkflowStatus[] = DEFAULT_STATUSES): ProgressCounts {
  const tally = tallyStatuses(statuses, list)
  return { ...tally, finished: finishedCount(tally, list), percent: finishedPercent(tally, list) }
}

/** Effective status for a PageSummary (explicit status, or with the default list inferred from signCount); null = not set. */
export function summaryStatus(summary: PageSummary | undefined, list: readonly WorkflowStatus[] = DEFAULT_STATUSES): GePageStatus | null {
  return effectivePageStatus(summary?.status, summary?.signCount ?? 0, list)
}

/** The latest `change[@type="modified"]` of a revisionDesc: when, and the GitHub login in `@who` when there is one. */
function readLastSave(revDesc: Element | undefined): { at: string; by?: string } | undefined {
  if (!revDesc) return undefined
  let best: { at: string; by?: string } | undefined
  for (const el of Array.from(revDesc.getElementsByTagNameNS('*', 'change'))) {
    if (el.getAttribute('type') !== 'modified') continue
    const at = el.getAttribute('when')
    if (!at) continue
    if (best && Date.parse(at) <= Date.parse(best.at)) continue
    const by = GITHUB_PERSON.exec(el.getAttribute('who') ?? '')?.[1]
    best = { at, ...(by ? { by } : {}) }
  }
  return best
}

/** Read graphic/@url, surface/@sameAs, title, status, and sign/line counts with a DOM parser. */
export function summarizePageTei(xml: string, parser: DOMParser = new DOMParser()): PageSummary {
  const doc = parser.parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) return {}
  const surface = doc.getElementsByTagNameNS('*', 'surface')[0]
  const graphic = surface?.getElementsByTagNameNS('*', 'graphic')[0]?.getAttribute('url') ?? undefined
  const canvas = surface?.getAttribute('sameAs') ?? undefined
  const title = doc.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim() || undefined

  const revDesc = doc.getElementsByTagNameNS('*', 'revisionDesc')[0]
  const rawStatus = revDesc?.getAttribute('status')
  const status = statusValue(rawStatus)
  const statusChanges = readStatusChanges(revDesc)
  const statusChange = statusChanges[0]
  const assignee = currentAssignee(readAssignmentChanges(revDesc))
  const lastSave = readLastSave(revDesc)

  let layerCount = 0
  let signCount = 0
  let wordCount = 0
  let lineCount = 0
  if (surface) {
    for (const child of Array.from(surface.children)) {
      if (child.localName !== 'zone') continue
      const type = child.getAttribute('type')
      if (type === 'lines') {
        for (const ln of Array.from(child.children)) {
          if (ln.localName === 'zone' && ln.getAttribute('type') === 'line') lineCount++
        }
      } else if (type === 'layer' && child.getAttribute('subtype') !== 'unlisted') {
        layerCount++
        for (const z of Array.from(child.children)) {
          if (z.localName !== 'zone') continue
          signCount++
          const seg = Array.from(z.children).find((c) => c.localName === 'seg')
          if (seg?.getAttribute('type') !== 'label') wordCount++
        }
      }
    }
  }

  return {
    graphic,
    canvas,
    title,
    ...(status ? { status } : {}),
    ...(statusChange ? { statusChange, statusChanges } : {}),
    ...(assignee ? { assignee } : {}),
    ...(lastSave ? { lastSave } : {}),
    wordCount,
    signCount,
    lineCount,
    layerCount,
  }
}

/** "Image 1 sur 86", "Page 3 of 120", "12 / 300": a counter, not a folio name. */
const COUNTER_LABEL = /^\D*\d+\s*(sur|of|de|von|\/)\s*\d+\s*$/i

/** The image's file name without extension, e.g. ms_fr_00225_0001_plat_superieur. */
function imageFileName(canvas: ManifestCanvas): string {
  const id = canvas.service?.id ?? canvas.imageUrl
  let path = ''
  try {
    path = new URL(id).pathname
  } catch {
    return ''
  }
  const last = decodeURIComponent(path.split('/').filter(Boolean).pop() ?? '')
  return last.replace(/\.(jpe?g|png|tiff?|jp2|webp)$/i, '')
}

/** Name for a canvas: its label, or the image file name when the label is only a counter. */
function canvasBaseName(canvas: ManifestCanvas, index: number): string {
  const fromLabel = COUNTER_LABEL.test(canvas.label) ? '' : slugify(canvas.label)
  return fromLabel || slugify(imageFileName(canvas)) || `p${String(index + 1).padStart(4, '0')}`
}

/**
 * Page names for canvases picked from a manifest, taken from the canvas labels
 * ("f. 1r" → "f-1r"), or the image file name when the label is only a counter
 * (BGE: "Image 1 sur 86"), with `-l` / `-r` for halves. Names already in the book
 * (or earlier in the same batch) get a `-2`, `-3`, … suffix.
 */
export function namesForCanvases(
  picks: { canvas: ManifestCanvas; index: number; part: CanvasPart }[],
  existing: Iterable<string>,
): string[] {
  const taken = new Set(existing)
  return picks.map(({ canvas, index, part }) => {
    const base = canvasBaseName(canvas, index)
    const suffix = part === 'left' ? '-l' : part === 'right' ? '-r' : ''
    return uniqueName(`${base}${suffix}`, taken)
  })
}

/** Build the page for a canvas (whole page or one half). */
export function pageFromCanvas(
  canvas: ManifestCanvas,
  part: CanvasPart,
  name: string,
  manifest?: string,
): NewPage {
  if (!canvas.width || !canvas.height) {
    throw new BookFormatError(`Canvas "${canvas.label}" has no image size in the manifest`, {
      key: 'canvasNoSize',
      values: { label: canvas.label },
    })
  }
  const region = partRegion(part, canvas.width, canvas.height)
  let graphic = canvas.imageUrl
  if (canvas.service) graphic = iiifImageUrl(canvas.service, region)
  else if (region) {
    throw new BookFormatError(`Canvas "${canvas.label}" has no IIIF image service, so it cannot be cut in half`, {
      key: 'canvasNoService',
      values: { label: canvas.label },
    })
  }
  const half = part === 'left' ? ' (left)' : part === 'right' ? ' (right)' : ''
  return {
    name,
    label: `${canvas.label || name}${half}`,
    graphic,
    width: region ? region.w : canvas.width,
    height: region ? region.h : canvas.height,
    canvas: canvas.id || undefined,
    manifest,
  }
}

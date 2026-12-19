// Pure helpers that turn OCR results into TEI document edits. Kept separate from
// the editor page so the mutations are unit-testable without rendering the
// OpenSeadragon/Annotorious viewer.

import type { TEIDocument, TEIPage, TEIZone, TEILine } from '@tei-iiif-editor/shared-types'
import type { PickedLine } from './batch'
import type { OcrDetection } from './types'

type IdGen = () => string
const defaultIdGen: IdGen = () => crypto.randomUUID()

/** Set `text` on the line linked to `zoneId` (corresp `#zoneId`) on the given
 *  page, creating the line if none exists. Returns a new document. */
export function upsertLineForZone(
  doc: TEIDocument,
  pageIndex: number,
  zoneId: string,
  text: string,
  makeId: IdGen = defaultIdGen,
): TEIDocument {
  const corresp = `#${zoneId}`
  return {
    ...doc,
    pages: doc.pages.map((page, idx) => {
      if (idx !== pageIndex) return page
      const existingIdx = page.lines.findIndex((l) => l.corresp === corresp)
      if (existingIdx >= 0) {
        return {
          ...page,
          lines: page.lines.map((l, i) => (i === existingIdx ? { ...l, text } : l)),
        }
      }
      const newLine: TEILine = { id: makeId(), corresp, n: '', type: 'line', text }
      return { ...page, lines: [...page.lines, newLine] }
    }),
  }
}

/** Ensure every zone on every page has at least one linked line, creating an
 *  empty line for any zone that lacks one. This keeps the editor's invariant
 *  "every region is a row in the text list" (unified model): an untranscribed
 *  region is then just an empty-text line, edited/OCR'd in place. Returns a new
 *  document (unchanged if nothing was missing). */
export function materializeLinesForZones(
  doc: TEIDocument,
  makeId: IdGen = defaultIdGen,
): TEIDocument {
  let changed = false
  const pages = doc.pages.map((page) => {
    const linked = new Set(
      page.lines.map((l) => l.corresp).filter(Boolean).map((c) => c.replace('#', '')),
    )
    const missing = page.zones.filter((z) => !linked.has(z.id))
    if (missing.length === 0) return page
    changed = true
    const added: TEILine[] = missing.map((z) => ({
      id: makeId(),
      corresp: `#${z.id}`,
      n: '',
      type: 'line',
      text: '',
    }))
    return { ...page, lines: [...page.lines, ...added] }
  })
  return changed ? { ...doc, pages } : doc
}

export interface CreatedZoneLine {
  /** `null` for a line the engine read but could not place. */
  zone: TEIZone | null
  line: TEILine
}

/** The type and subtype given to every line a page OCR creates. */
export interface OcrLineAttrs {
  type?: string
  subtype?: string
}

/** Normalise the attributes chosen in the page OCR dialog: an empty type falls
 *  back to `line`, an empty subtype is left out. */
function lineAttrsOf(attrs?: OcrLineAttrs): { type: string; subtype?: string } {
  const type = attrs?.type?.trim() || 'line'
  const subtype = attrs?.subtype?.trim()
  return subtype ? { type, subtype } : { type }
}

/** Convert full-page OCR detections (boxes in declared graphic px) into zone +
 *  line pairs, in reading order. A detection without a box becomes a line
 *  with no zone (kept so nothing read is lost). Zero-area boxes are dropped.
 *  Every line gets `attrs` (type `line`, no subtype, by default). */
export function detectionsToZonesAndLines(
  detections: OcrDetection[],
  makeId: IdGen = defaultIdGen,
  attrs?: OcrLineAttrs,
): CreatedZoneLine[] {
  const lineAttrs = lineAttrsOf(attrs)
  const created: CreatedZoneLine[] = []
  for (const d of detections) {
    const text = d.text.trim()
    if (!d.box) {
      if (text) created.push({ zone: null, line: { id: makeId(), corresp: '', n: '', ...lineAttrs, text } })
      continue
    }
    const [x, y, w, h] = d.box
    if (w <= 0 || h <= 0) continue
    const zoneId = `zone-${makeId()}`
    const zone: TEIZone = {
      id: zoneId,
      ulx: Math.round(x),
      uly: Math.round(y),
      lrx: Math.round(x + w),
      lry: Math.round(y + h),
    }
    const line: TEILine = {
      id: makeId(),
      corresp: `#${zoneId}`,
      n: '',
      ...lineAttrs,
      text,
    }
    created.push({ zone, line })
  }
  return created
}

/** The same for a page of which some lines stay: those are the page's own line and
 *  zone, by which `replacePageWithOcr` knows them. */
export function pickedZonesAndLines(
  page: TEIPage,
  detections: OcrDetection[],
  picked: PickedLine[],
  makeId: IdGen = defaultIdGen,
  attrs?: OcrLineAttrs,
): CreatedZoneLine[] {
  const zoneById = new Map(page.zones.map((z) => [z.id, z]))
  return picked.flatMap(({ from, index }) => {
    if (from === 'reading') return detectionsToZonesAndLines([detections[index]], makeId, attrs)
    const line = page.lines[index]
    return [{ zone: zoneById.get(line.corresp.replace(/^#/, '')) ?? null, line }]
  })
}

/** Each zone once: two lines that stay may share one. */
function zonesOf(created: CreatedZoneLine[]): TEIZone[] {
  return [...new Set(created.flatMap((c) => (c.zone ? [c.zone] : [])))]
}

/** The zones already on the page that a range covers: those whose centre lies
 *  inside it (the same rule as Local OCR's `reading.merge`). The range itself
 *  is not counted. */
export function zonesInRange(zones: TEIZone[], range: TEIZone): TEIZone[] {
  return zones.filter((z) => {
    if (z.id === range.id) return false
    const cx = (Number(z.ulx) + Number(z.lrx)) / 2
    const cy = (Number(z.uly) + Number(z.lry)) / 2
    return cx >= range.ulx && cx <= range.lrx && cy >= range.uly && cy <= range.lry
  })
}

/** Put what was read inside a range in place of what the page had there.
 *
 *  - The zones inside the range (`zonesInRange`) go, with their lines — the
 *    reading being replaced, usually an earlier OCR whose order was wrong.
 *    Undo brings them back.
 *  - The new zones and lines go where the first of the removed ones stood, so
 *    the rest of the page keeps its order; with nothing removed, at the end.
 *  - The zone drawn to mark the range goes too. Its line goes if empty, and is
 *    kept without a zone if someone typed in it.
 *  - Lines without a zone are left alone: nothing says where they belong.
 *
 *  Returns a new document. */
export function replaceRangeWithOcr(
  doc: TEIDocument,
  pageIndex: number,
  rangeZoneId: string,
  created: CreatedZoneLine[],
): TEIDocument {
  return {
    ...doc,
    pages: doc.pages.map((page, idx) => {
      if (idx !== pageIndex) return page
      const range = page.zones.find((z) => z.id === rangeZoneId)
      const inside = new Set(range ? zonesInRange(page.zones, range).map((z) => z.id) : [])
      const rangeRef = `#${rangeZoneId}`

      const zones: TEIZone[] = []
      let zoneAt: number | null = null
      for (const z of page.zones) {
        if (inside.has(z.id)) {
          zoneAt ??= zones.length
          continue
        }
        if (z.id !== rangeZoneId) zones.push(z)
      }

      const lines: TEILine[] = []
      let lineAt: number | null = null
      for (const l of page.lines) {
        const id = l.corresp ? l.corresp.replace(/^#/, '') : ''
        if (id && inside.has(id)) {
          lineAt ??= lines.length
          continue
        }
        if (l.corresp === rangeRef) {
          if (l.text.trim() !== '') lines.push({ ...l, corresp: '' })
          continue
        }
        lines.push(l)
      }

      const newZones = zonesOf(created)
      const newLines = created.map((c) => c.line)
      const zi = zoneAt ?? zones.length
      const li = lineAt ?? lines.length
      return {
        ...page,
        zones: [...zones.slice(0, zi), ...newZones, ...zones.slice(zi)],
        lines: [...lines.slice(0, li), ...newLines, ...lines.slice(li)],
      }
    }),
  }
}

const isPlain = (line: TEILine) => (!line.type || line.type === 'line') && !line.subtype

/** Put a fresh reading of a whole page in place of everything the page had, except
 *  the page's own lines that are among `created` (`pickedZonesAndLines`).
 *
 *  Types a person gave to lines (headword, colophon, ...) are carried over: a new
 *  line takes the type and subtype of the old line whose zone it overlaps most,
 *  if they share at least half of the smaller one — unless the user chose a type for
 *  this reading. `lostTypes` counts the typed
 *  lines that no new line took over from, so the user can be told.
 *
 *  Returns the document unchanged when nothing was read. */
export function replacePageWithOcr(
  doc: TEIDocument,
  pageIndex: number,
  created: CreatedZoneLine[],
): { doc: TEIDocument; lostTypes: number } {
  const page = doc.pages[pageIndex]
  if (!page || created.length === 0) return { doc, lostTypes: 0 }

  const zoneById = new Map(page.zones.map((z) => [z.id, z]))
  const stays = new Set(created.map((c) => c.line))
  const goes = page.lines.filter((l) => !stays.has(l))
  const old = goes.map((line) => ({ line, zone: zoneById.get(line.corresp.replace(/^#/, '')) }))
  const area = (z: TEIZone) => Math.max(0, z.lrx - z.ulx) * Math.max(0, z.lry - z.uly)
  const shared = (a: TEIZone, b: TEIZone) =>
    Math.max(0, Math.min(a.lrx, b.lrx) - Math.max(a.ulx, b.ulx)) *
    Math.max(0, Math.min(a.lry, b.lry) - Math.max(a.uly, b.uly))

  const present = new Set(page.lines)
  const takenOver = new Set<TEILine>()
  const lines = created.map(({ zone, line }) => {
    if (!zone || present.has(line) || !isPlain(line)) return line
    let best: TEILine | null = null
    let most = 0
    for (const o of old) {
      if (!o.zone) continue
      const s = shared(zone, o.zone)
      if (s > most && s >= Math.min(area(zone), area(o.zone)) / 2) {
        best = o.line
        most = s
      }
    }
    if (!best || isPlain(best)) return line
    takenOver.add(best)
    return { ...line, type: best.type, subtype: best.subtype }
  })

  return {
    doc: {
      ...doc,
      pages: doc.pages.map((p, i) => (i === pageIndex ? { ...p, zones: zonesOf(created), lines } : p)),
    },
    lostTypes: goes.filter((l) => !isPlain(l) && !takenOver.has(l)).length,
  }
}

/** Whether someone has marked up the lines of a page (any type but `line`). */
export function hasTypedLines(page: { lines: TEILine[] }): boolean {
  return page.lines.some((l) => !isPlain(l))
}

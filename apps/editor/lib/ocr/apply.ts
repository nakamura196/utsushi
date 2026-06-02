// Pure helpers that turn OCR results into TEI document edits. Kept separate from
// the editor page so the mutations are unit-testable without rendering the
// OpenSeadragon/Annotorious viewer.

import type { TEIDocument, TEIZone, TEILine } from '@tei-iiif-editor/shared-types'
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
  zone: TEIZone
  line: TEILine
}

/** Convert full-page OCR detections (boxes in declared graphic px) into zone +
 *  line pairs. Zero-area detections are dropped. */
export function detectionsToZonesAndLines(
  detections: OcrDetection[],
  makeId: IdGen = defaultIdGen,
): CreatedZoneLine[] {
  const created: CreatedZoneLine[] = []
  for (const d of detections) {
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
      type: 'line',
      text: d.text.trim(),
    }
    created.push({ zone, line })
  }
  return created
}

/** Append created zones + lines to the given page. Returns a new document. */
export function appendZonesAndLines(
  doc: TEIDocument,
  pageIndex: number,
  created: CreatedZoneLine[],
): TEIDocument {
  if (created.length === 0) return doc
  return {
    ...doc,
    pages: doc.pages.map((page, idx) => {
      if (idx !== pageIndex) return page
      return {
        ...page,
        zones: [...page.zones, ...created.map((c) => c.zone)],
        lines: [...page.lines, ...created.map((c) => c.line)],
      }
    }),
  }
}

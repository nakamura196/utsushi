// Pure TEI document-edit helpers shared by the editor page. Kept separate from
// the page component so the mutations are unit-testable without rendering the
// OpenSeadragon/Annotorious viewer.

import type { TEIDocument, TEIZone, TEILine } from '@tei-iiif-editor/shared-types'

/** The line a newly created line is inserted after, identified by its stable
 *  id or by its zone reference (corresp). `lineId` wins when both resolve. */
export interface LineAnchor {
  lineId?: string
  corresp?: string
}

function anchorIndex(lines: TEILine[], anchor?: LineAnchor | null): number {
  if (anchor?.lineId) {
    const i = lines.findIndex((l) => l.id === anchor.lineId)
    if (i !== -1) return i
  }
  if (anchor?.corresp) {
    const i = lines.findIndex((l) => l.corresp === anchor.corresp)
    if (i !== -1) return i
  }
  return lines.length - 1
}

/** Add `zone` and its linked `line` to the page. The line goes right after the
 *  anchor line when one resolves, otherwise at the end (#234 — appending always
 *  at the end forced a long scroll back on pages with many lines). The zones
 *  array only drives the "#N" labels, so the zone itself is always appended. */
export function insertZoneAndLinkedLine(
  doc: TEIDocument,
  pageIndex: number,
  zone: TEIZone,
  line: TEILine,
  anchor?: LineAnchor | null,
): TEIDocument {
  return {
    ...doc,
    pages: doc.pages.map((page, idx) => {
      if (idx !== pageIndex) return page
      const lines = [...page.lines]
      lines.splice(anchorIndex(lines, anchor) + 1, 0, line)
      return { ...page, zones: [...page.zones, zone], lines }
    }),
  }
}

/** The regions of the document that have no text yet: how many, and on which pages (from 1). */
export function untranscribedPages(doc: TEIDocument): { count: number; pages: number[] } {
  let count = 0
  const pages: number[] = []
  doc.pages.forEach((page, i) => {
    const filled = new Set(page.lines.filter((l) => l.text.trim()).map((l) => l.corresp))
    const left = page.zones.filter((z) => !filled.has(`#${z.id}`)).length
    count += left
    if (left) pages.push(i + 1)
  })
  return { count, pages }
}

import { insertZoneAndLinkedLine, type LineAnchor } from '@/lib/tei-edit'
import type { TEIDocument, TEIZone, TEILine } from '@tei-iiif-editor/shared-types'

function makeDoc(): TEIDocument {
  return {
    pages: [
      {
        id: 'p1',
        n: '1',
        ulx: 0,
        uly: 0,
        lrx: 640,
        lry: 880,
        zones: [
          { id: 'z1', ulx: 10, uly: 10, lrx: 110, lry: 40 },
          { id: 'z3', ulx: 10, uly: 100, lrx: 110, lry: 140 },
        ],
        lines: [
          { id: 'l1', corresp: '#z1', n: '1', type: 'line', text: 'first' },
          { id: 'l2', corresp: '', n: '2', type: 'line', text: 'unlinked' },
          { id: 'l3', corresp: '#z3', n: '3', type: 'line', text: 'third' },
        ],
      },
      {
        id: 'p2',
        n: '2',
        ulx: 0,
        uly: 0,
        lrx: 640,
        lry: 880,
        zones: [],
        lines: [{ id: 'l4', corresp: '', n: '1', type: 'line', text: 'other page' }],
      },
    ],
  }
}

function makeZone(id: string): TEIZone {
  return { id, ulx: 20, uly: 20, lrx: 60, lry: 60 }
}

function makeLine(id: string, zoneId: string): TEILine {
  return { id, corresp: `#${zoneId}`, n: '', type: 'line', text: '' }
}

function lineIds(doc: TEIDocument, pageIndex = 0): string[] {
  return doc.pages[pageIndex].lines.map((l) => l.id)
}

describe('insertZoneAndLinkedLine', () => {
  const zone = makeZone('z-new')
  const line = makeLine('l-new', 'z-new')

  it('appends the line at the end when no anchor is given', () => {
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, null)
    expect(lineIds(result)).toEqual(['l1', 'l2', 'l3', 'l-new'])
  })

  it('appends the line at the end when the anchor is undefined', () => {
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line)
    expect(lineIds(result)).toEqual(['l1', 'l2', 'l3', 'l-new'])
  })

  it('inserts the line right after the anchor matched by stable line id', () => {
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, { lineId: 'l1' })
    expect(lineIds(result)).toEqual(['l1', 'l-new', 'l2', 'l3'])
  })

  it('anchors on a line with no linked zone via its stable id', () => {
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, { lineId: 'l2' })
    expect(lineIds(result)).toEqual(['l1', 'l2', 'l-new', 'l3'])
  })

  it('inserts the line right after the anchor matched by corresp', () => {
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, { corresp: '#z3' })
    expect(lineIds(result)).toEqual(['l1', 'l2', 'l3', 'l-new'])

    const result2 = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, { corresp: '#z1' })
    expect(lineIds(result2)).toEqual(['l1', 'l-new', 'l2', 'l3'])
  })

  it('prefers the line-id match over the corresp match when both resolve', () => {
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, {
      lineId: 'l1',
      corresp: '#z3',
    })
    expect(lineIds(result)).toEqual(['l1', 'l-new', 'l2', 'l3'])
  })

  it('falls back to the corresp match when the line id no longer exists', () => {
    // e.g. the anchor line was deleted, but its zone reference still resolves
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, {
      lineId: 'gone',
      corresp: '#z1',
    })
    expect(lineIds(result)).toEqual(['l1', 'l-new', 'l2', 'l3'])
  })

  it('appends at the end when the anchor resolves to nothing', () => {
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, {
      lineId: 'gone',
      corresp: '#gone',
    })
    expect(lineIds(result)).toEqual(['l1', 'l2', 'l3', 'l-new'])
  })

  it('does not treat an empty corresp as a match for unlinked lines', () => {
    // An anchor built from a deselected state must not latch onto 'l2' (corresp '').
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, { corresp: '' })
    expect(lineIds(result)).toEqual(['l1', 'l2', 'l3', 'l-new'])
  })

  it('inserts into an empty page', () => {
    const doc = makeDoc()
    doc.pages[0].lines = []
    doc.pages[0].zones = []
    const result = insertZoneAndLinkedLine(doc, 0, zone, line, { lineId: 'gone' })
    expect(lineIds(result)).toEqual(['l-new'])
    expect(result.pages[0].zones.map((z) => z.id)).toEqual(['z-new'])
  })

  it('always appends the zone at the end regardless of the line anchor', () => {
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, { lineId: 'l1' })
    expect(result.pages[0].zones.map((z) => z.id)).toEqual(['z1', 'z3', 'z-new'])
  })

  it('only touches the target page', () => {
    const doc = makeDoc()
    const result = insertZoneAndLinkedLine(doc, 0, zone, line, { lineId: 'l1' })
    expect(result.pages[1]).toBe(doc.pages[1])
  })

  it('does not mutate the input document', () => {
    const doc = makeDoc()
    const snapshot = JSON.parse(JSON.stringify(doc))
    insertZoneAndLinkedLine(doc, 0, zone, line, { lineId: 'l1' })
    expect(doc).toEqual(snapshot)
  })

  it('keeps the zone-line link via corresp on the inserted line', () => {
    const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, { lineId: 'l2' })
    const inserted = result.pages[0].lines.find((l) => l.id === 'l-new')!
    expect(inserted.corresp).toBe('#z-new')
    expect(result.pages[0].zones.some((z) => z.id === 'z-new')).toBe(true)
  })

  describe('ticket #234 scenarios', () => {
    it('inserts consecutive draws in drawing order when each new line becomes the next anchor', () => {
      // The editor re-anchors on the line it just created (insertAnchorRef =
      // { lineId: newLine.id }) — three rectangles drawn after clicking 'l1'
      // must land as l1, A, B, C, not l1, C, B, A.
      let doc = makeDoc()
      let anchor: LineAnchor = { lineId: 'l1' }
      for (const id of ['A', 'B', 'C']) {
        const l = makeLine(`l-${id}`, `z-${id}`)
        doc = insertZoneAndLinkedLine(doc, 0, makeZone(`z-${id}`), l, anchor)
        anchor = { lineId: l.id }
      }
      expect(lineIds(doc)).toEqual(['l1', 'l-A', 'l-B', 'l-C', 'l2', 'l3'])
    })

    it('keeps the legacy behavior (append at end) when the operator selected nothing', () => {
      let doc = makeDoc()
      for (const id of ['A', 'B']) {
        doc = insertZoneAndLinkedLine(doc, 0, makeZone(`z-${id}`), makeLine(`l-${id}`, `z-${id}`), null)
      }
      expect(lineIds(doc)).toEqual(['l1', 'l2', 'l3', 'l-A', 'l-B'])
    })

    it('anchors on the line of a rectangle selected on the image (corresp anchor)', () => {
      // Selecting a rectangle sets the anchor by corresp; drawing then clears
      // the selection, but the kept anchor still places the line after it.
      const result = insertZoneAndLinkedLine(makeDoc(), 0, zone, line, { corresp: '#z1' })
      expect(lineIds(result)).toEqual(['l1', 'l-new', 'l2', 'l3'])
    })
  })
})

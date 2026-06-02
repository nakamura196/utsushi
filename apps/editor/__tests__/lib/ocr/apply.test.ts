import {
  upsertLineForZone,
  detectionsToZonesAndLines,
  appendZonesAndLines,
  materializeLinesForZones,
} from '@/lib/ocr/apply'
import type { TEIDocument } from '@tei-iiif-editor/shared-types'

function makeDoc(): TEIDocument {
  return {
    header: '',
    pages: [
      {
        id: 'p1',
        n: '1',
        ulx: 0,
        uly: 0,
        lrx: 640,
        lry: 880,
        zones: [{ id: 'z1', ulx: 10, uly: 10, lrx: 110, lry: 40 }],
        lines: [{ id: 'l1', corresp: '#z1', n: '1', type: 'line', text: 'old' }],
      },
      {
        id: 'p2',
        n: '2',
        ulx: 0,
        uly: 0,
        lrx: 640,
        lry: 880,
        zones: [],
        lines: [],
      },
    ],
  } as unknown as TEIDocument
}

let counter = 0
const seqId = () => `id-${++counter}`
beforeEach(() => {
  counter = 0
})

describe('materializeLinesForZones', () => {
  it('adds an empty line for each zone that has none', () => {
    const doc: TEIDocument = {
      header: '',
      pages: [
        {
          id: 'p1', n: '1', ulx: 0, uly: 0, lrx: 640, lry: 880,
          zones: [
            { id: 'za', ulx: 0, uly: 0, lrx: 10, lry: 10 },
            { id: 'zb', ulx: 0, uly: 0, lrx: 10, lry: 10 },
          ],
          lines: [{ id: 'l1', corresp: '#za', n: '1', type: 'line', text: 'has text' }],
        },
      ],
    } as unknown as TEIDocument

    const next = materializeLinesForZones(doc, seqId)
    // zb gains an empty line; za's existing line is untouched.
    expect(next.pages[0].lines).toHaveLength(2)
    const zbLine = next.pages[0].lines.find((l) => l.corresp === '#zb')
    expect(zbLine).toEqual({ id: 'id-1', corresp: '#zb', n: '', type: 'line', text: '' })
    expect(next.pages[0].lines.find((l) => l.corresp === '#za')!.text).toBe('has text')
  })

  it('returns the same document when every zone already has a line', () => {
    const doc = makeDoc()
    // Page 0 zone z1 already has line l1; page 1 has no zones → nothing to add.
    expect(materializeLinesForZones(doc, seqId)).toBe(doc)
  })
})

describe('upsertLineForZone', () => {
  it('updates the existing line linked to the zone', () => {
    const next = upsertLineForZone(makeDoc(), 0, 'z1', 'new text', seqId)
    expect(next.pages[0].lines).toHaveLength(1)
    expect(next.pages[0].lines[0].text).toBe('new text')
    expect(next.pages[0].lines[0].id).toBe('l1') // preserved
  })

  it('creates a new line when the zone has none', () => {
    const next = upsertLineForZone(makeDoc(), 1, 'znew', 'hello', seqId)
    expect(next.pages[1].lines).toHaveLength(1)
    expect(next.pages[1].lines[0]).toEqual({
      id: 'id-1',
      corresp: '#znew',
      n: '',
      type: 'line',
      text: 'hello',
    })
  })

  it('does not mutate the original document', () => {
    const doc = makeDoc()
    upsertLineForZone(doc, 0, 'z1', 'changed', seqId)
    expect(doc.pages[0].lines[0].text).toBe('old')
  })

  it('leaves other pages untouched', () => {
    const doc = makeDoc()
    const next = upsertLineForZone(doc, 0, 'z1', 'x', seqId)
    expect(next.pages[1]).toBe(doc.pages[1]) // same reference, not re-created
  })
})

describe('detectionsToZonesAndLines', () => {
  it('maps detections to zone + line pairs, rounding and trimming', () => {
    const created = detectionsToZonesAndLines(
      [{ box: [10.4, 20.6, 100, 30], text: '  hi  ' }],
      seqId,
    )
    expect(created).toHaveLength(1)
    expect(created[0].zone).toEqual({ id: 'zone-id-1', ulx: 10, uly: 21, lrx: 110, lry: 51 })
    expect(created[0].line).toEqual({
      id: 'id-2',
      corresp: '#zone-id-1',
      n: '',
      type: 'line',
      text: 'hi',
    })
  })

  it('drops zero-area detections', () => {
    const created = detectionsToZonesAndLines(
      [{ box: [0, 0, 0, 10], text: 'x' }, { box: [0, 0, 10, 10], text: 'ok' }],
      seqId,
    )
    expect(created).toHaveLength(1)
    expect(created[0].line.text).toBe('ok')
  })
})

describe('appendZonesAndLines', () => {
  it('appends created zones and lines to the page', () => {
    const created = detectionsToZonesAndLines([{ box: [0, 0, 10, 10], text: 'a' }], seqId)
    const next = appendZonesAndLines(makeDoc(), 1, created)
    expect(next.pages[1].zones).toHaveLength(1)
    expect(next.pages[1].lines).toHaveLength(1)
  })

  it('returns the same document for an empty list', () => {
    const doc = makeDoc()
    expect(appendZonesAndLines(doc, 0, [])).toBe(doc)
  })
})

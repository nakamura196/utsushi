import {
  upsertLineForZone,
  detectionsToZonesAndLines,
  materializeLinesForZones,
  pickedZonesAndLines,
  replacePageWithOcr,
  replaceRangeWithOcr,
  zonesInRange,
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

  it('keeps a line without a position as a line with no zone', () => {
    const created = detectionsToZonesAndLines(
      [{ box: [0, 0, 10, 10], text: 'a' }, { box: null, text: ' b ' }, { box: null, text: ' ' }],
      seqId,
    )
    expect(created).toHaveLength(2)
    expect(created[1].zone).toBeNull()
    expect(created[1].line).toMatchObject({ corresp: '', text: 'b' })
  })

  it('gives every line the chosen type and subtype', () => {
    const created = detectionsToZonesAndLines(
      [{ box: [0, 0, 10, 10], text: 'a' }, { box: null, text: 'b' }],
      seqId,
      { type: 'onshaku', subtype: ' head ' },
    )
    expect(created.map((c) => [c.line.type, c.line.subtype])).toEqual([
      ['onshaku', 'head'],
      ['onshaku', 'head'],
    ])
  })

  it('falls back to type line and no subtype when they are empty', () => {
    const [c] = detectionsToZonesAndLines([{ box: [0, 0, 10, 10], text: 'a' }], seqId, { type: ' ', subtype: '' })
    expect(c.line.type).toBe('line')
    expect('subtype' in c.line).toBe(false)
  })
})

/** A page read by NDL: a right column (z1), a 割注 pair read left-first
 *  (z2 left, z3 right), a left column (z4), a zone-less line, and the range
 *  the proofreader drew around the 割注 (r). */
function rangeDoc(): TEIDocument {
  return {
    header: '',
    pages: [
      {
        id: 'p1',
        n: '1',
        ulx: 0,
        uly: 0,
        lrx: 1000,
        lry: 1000,
        zones: [
          { id: 'z1', ulx: 800, uly: 0, lrx: 900, lry: 900 },
          { id: 'z2', ulx: 500, uly: 0, lrx: 550, lry: 400 },
          { id: 'z3', ulx: 560, uly: 0, lrx: 610, lry: 400 },
          { id: 'z4', ulx: 100, uly: 0, lrx: 200, lry: 900 },
          { id: 'r', ulx: 480, uly: 0, lrx: 640, lry: 500 },
        ],
        lines: [
          { id: 'l1', corresp: '#z1', n: '', type: 'line', text: 'right' },
          { id: 'l2', corresp: '#z2', n: '', type: 'line', text: 'left-small' },
          { id: 'l3', corresp: '#z3', n: '', type: 'line', text: 'right-small' },
          { id: 'lx', corresp: '', n: '', type: 'line', text: 'floating' },
          { id: 'l4', corresp: '#z4', n: '', type: 'line', text: 'left' },
          { id: 'lr', corresp: '#r', n: '', type: 'line', text: '' },
        ],
      },
    ],
  } as unknown as TEIDocument
}

describe('zonesInRange', () => {
  it('takes the zones whose centre is inside, not the range itself', () => {
    const page = rangeDoc().pages[0]
    const range = page.zones.find((z) => z.id === 'r')!
    expect(zonesInRange(page.zones, range).map((z) => z.id)).toEqual(['z2', 'z3'])
  })
})

describe('replaceRangeWithOcr', () => {
  const read = () =>
    detectionsToZonesAndLines(
      [
        { box: [560, 0, 50, 400], text: 'right-small' },
        { box: null, text: 'unplaced' },
        { box: [500, 0, 50, 400], text: 'left-small' },
      ],
      seqId,
    )

  it('puts the new lines where the old ones in the range stood', () => {
    const page = replaceRangeWithOcr(rangeDoc(), 0, 'r', read()).pages[0]
    expect(page.lines.map((l) => l.text)).toEqual([
      'right',
      'right-small',
      'unplaced',
      'left-small',
      'floating',
      'left',
    ])
    // Old zones and the range are gone; new zones sit where z2 was.
    expect(page.zones.map((z) => z.id)).toEqual(['z1', 'zone-id-1', 'zone-id-4', 'z4'])
    expect(page.lines[2].corresp).toBe('')
  })

  it('keeps the range line, unlinked, when someone typed in it', () => {
    const doc = rangeDoc()
    doc.pages[0].lines[5].text = 'note'
    const page = replaceRangeWithOcr(doc, 0, 'r', read()).pages[0]
    expect(page.lines.find((l) => l.id === 'lr')).toMatchObject({ corresp: '', text: 'note' })
  })

  it('appends when the range covered nothing', () => {
    const doc = rangeDoc()
    doc.pages[0].zones[4] = { id: 'r', ulx: 300, uly: 0, lrx: 400, lry: 100 }
    const page = replaceRangeWithOcr(doc, 0, 'r', read()).pages[0]
    expect(page.lines.map((l) => l.text).slice(-3)).toEqual(['right-small', 'unplaced', 'left-small'])
    expect(page.zones.map((z) => z.id)).toEqual(['z1', 'z2', 'z3', 'z4', 'zone-id-1', 'zone-id-4'])
  })
})

describe('pickedZonesAndLines', () => {
  const at = (x: number, text: string) => ({ box: [x, 0, 50, 400] as [number, number, number, number], text })
  it('leaves the lines that stay as they are, with their zones, in the chosen order', () => {
    const doc = rangeDoc()
    const page = doc.pages[0]
    page.lines[1].type = 'onshaku'
    const created = pickedZonesAndLines(page, [at(800, 'new right'), at(500, 'new small')], [
      { from: 'reading', index: 0 },
      { from: 'page', index: 1 },
      { from: 'page', index: 3 },
    ])
    const { doc: next, lostTypes } = replacePageWithOcr(doc, 0, created)
    const after = next.pages[0]
    expect(after.lines.map((l) => l.text)).toEqual(['new right', 'left-small', 'floating'])
    expect(after.lines[1]).toBe(page.lines[1])
    expect(after.lines[2]).toBe(page.lines[3])
    expect(after.zones).toHaveLength(2)
    expect(after.zones[1]).toBe(page.zones[1])
    expect(lostTypes).toBe(0)
  })

  it('does not give the type of a line that stays to the line read there', () => {
    const doc = rangeDoc()
    const page = doc.pages[0]
    page.lines[1].type = 'onshaku'
    const created = pickedZonesAndLines(page, [at(500, 'again')], [{ from: 'page', index: 1 }, { from: 'reading', index: 0 }])
    expect(replacePageWithOcr(doc, 0, created).doc.pages[0].lines.map((l) => l.type)).toEqual(['onshaku', 'line'])
  })
})

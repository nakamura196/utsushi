import { describe, expect, it } from 'vitest'
import { addSign, deleteSign, hasChanges, idsOnPage, moveSign, parseTags, revisionTime, setShape, updateSign } from '@/lib/ge-edit'
import { openGePage, serializeGePage, type GePage, type GeSign } from '@/lib/ge-profile'

const sign = (id: string, text: string, extra: Partial<GeSign> = {}): GeSign => ({
  id,
  shape: { kind: 'rect', ulx: 0, uly: 0, lrx: 10, lry: 10 },
  text,
  tags: [],
  notes: [],
  ...extra,
})

const PAGE: GePage = {
  title: 'T',
  authority: 'A',
  idno: 'p',
  sourceDesc: 'S',
  graphic: 'https://example.org/iiif/p/full/full/0/default.jpg',
  width: 100,
  height: 100,
  layers: [
    { id: 'L_a', name: 'a', unlisted: false, signs: [sign('z1', 'one'), sign('z2', 'two'), sign('z3', 'three')] },
    { id: 'L_b', name: 'b', unlisted: false, signs: [sign('z4', 'four', { tags: ['#A'], notes: ['n'] })] },
  ],
}

describe('updateSign', () => {
  it('changes one sign and leaves the given page as it was', () => {
    const next = updateSign(PAGE, 'z4', { text: 'FOUR', tags: ['#A', '#B'], notes: [] })
    expect(next.layers[1].signs[0]).toMatchObject({ text: 'FOUR', tags: ['#A', '#B'], notes: [] })
    expect(PAGE.layers[1].signs[0].text).toBe('four')
    expect(next.layers[0]).toBe(PAGE.layers[0])
  })

  it('returns the same page for an unknown sign', () => {
    expect(updateSign(PAGE, 'nope', { text: 'x' })).toBe(PAGE)
  })
})

describe('moveSign', () => {
  it('moves a sign within its layer', () => {
    expect(moveSign(PAGE, 'z2', -1).layers[0].signs.map((s) => s.id)).toEqual(['z2', 'z1', 'z3'])
    expect(moveSign(PAGE, 'z2', 1).layers[0].signs.map((s) => s.id)).toEqual(['z1', 'z3', 'z2'])
  })

  it('does nothing at either end', () => {
    expect(moveSign(PAGE, 'z1', -1)).toBe(PAGE)
    expect(moveSign(PAGE, 'z3', 1)).toBe(PAGE)
    expect(moveSign(PAGE, 'z4', 1)).toBe(PAGE)
  })
})

describe('parseTags', () => {
  it('splits on any whitespace and drops duplicates', () => {
    expect(parseTags('  #A  #B\t#A\n')).toEqual(['#A', '#B'])
    expect(parseTags('   ')).toEqual([])
  })
})

describe('hasChanges', () => {
  it('is false for edits that write the same file', () => {
    expect(hasChanges(PAGE, PAGE)).toBe(false)
    expect(hasChanges(PAGE, updateSign(PAGE, 'z1', { text: 'one' }))).toBe(false)
    expect(hasChanges(PAGE, updateSign(PAGE, 'z1', { text: 'uno' }))).toBe(true)
  })
})

describe('an edited page still round-trips', () => {
  it('with markup characters, line breaks and new notes', () => {
    let p = updateSign(PAGE, 'z1', { text: 'a < b & "c"\nd', notes: ['x > y', ''] })
    p = updateSign(p, 'z2', { tags: parseTags('#A&B #C') })
    p = moveSign(p, 'z3', -1)
    p = { ...p, updated: revisionTime(new Date('2026-11-18T12:34:56.789Z')) }
    const opened = openGePage(serializeGePage(p))
    expect(opened).toMatchObject({ ok: true, editable: true })
    if (!opened.ok) return
    expect(opened.page.updated).toBe('2026-11-18T12:34:56Z')
    expect(opened.page.layers[0].signs.map((s) => s.id)).toEqual(['z1', 'z3', 'z2'])
    expect(opened.page.layers[0].signs[0]).toMatchObject({ text: 'a < b & "c"\nd', notes: ['x > y', ''] })
    expect(opened.page.layers[0].signs[2].tags).toEqual(['#A&B', '#C'])
  })
})

describe('addSign / setShape / deleteSign (Stage 3c)', () => {
  const poly = { kind: 'polygon' as const, points: [[1, 1], [20, 1], [10, 15]] as [number, number][] }

  it('adds an empty sign at the end of the layer, and the page round-trips', () => {
    const next = addSign(PAGE, 'L_a', poly, 'z_new')
    expect(next.layers[0].signs.map((s) => s.id)).toEqual(['z1', 'z2', 'z3', 'z_new'])
    expect(next.layers[0].signs[3]).toMatchObject({ text: '', tags: [], notes: [], shape: poly })
    expect(next.layers[1]).toBe(PAGE.layers[1])
    const xml = serializeGePage(next)
    expect(xml).toContain('<zone type="sign" subtype="polygon" xml:id="z_new">')
    expect(xml).toContain('<path points="1,1 20,1 10,15"/>')
    const opened = openGePage(xml)
    expect(opened.ok && opened.editable).toBe(true)
  })

  it('refuses an unknown layer or an id already on the page', () => {
    expect(addSign(PAGE, 'L_x', poly, 'z_new')).toBe(PAGE)
    expect(addSign(PAGE, 'L_a', poly, 'z4')).toBe(PAGE)
    expect(addSign(PAGE, 'L_a', poly, 'L_b')).toBe(PAGE)
    expect(idsOnPage(PAGE)).toEqual(new Set(['L_a', 'L_b', 'z1', 'z2', 'z3', 'z4']))
  })

  it('replaces a shape, including rect to polygon', () => {
    const next = setShape(PAGE, 'z2', poly)
    expect(next.layers[0].signs[1].shape).toEqual(poly)
    expect(next.layers[0].signs[1].text).toBe('two')
    expect(setShape(PAGE, 'nope', poly)).toBe(PAGE)
  })

  it('deletes a sign with its notes', () => {
    const next = deleteSign(PAGE, 'z4')
    expect(next.layers[1].signs).toEqual([])
    expect(serializeGePage(next)).not.toContain('<note')
    expect(deleteSign(PAGE, 'nope')).toBe(PAGE)
    expect(hasChanges(PAGE, next)).toBe(true)
  })
})

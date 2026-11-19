import { describe, expect, it } from 'vitest'
import { hasChanges, moveSign, parseTags, revisionTime, updateSign } from '@/lib/ge-edit'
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

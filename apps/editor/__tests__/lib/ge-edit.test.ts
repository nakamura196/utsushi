import { describe, expect, it } from 'vitest'
import {
  addLayer,
  addNoteToSigns,
  addSign,
  addTagsToSigns,
  deleteLayer,
  deleteSign,
  deleteSigns,
  hasChanges,
  idsOnPage,
  layerDeleteBlock,
  moveLayer,
  moveSign,
  moveSignsToIndex,
  moveSignsToLayer,
  moveSignToIndex,
  moveSignToLayer,
  newLayerId,
  nextLayerColor,
  parseTags,
  revisionTime,
  setShape,
  updateLayer,
  updateSign,
  LAYER_COLORS,
} from '@/lib/ge-edit'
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

describe('layers (Stage 3d)', () => {
  const EMPTY: GePage = { ...PAGE, layers: [] }

  it('adds a first layer to a page without layers, and the file then lists it as a writing stage', () => {
    const next = addLayer(EMPTY, 'L_new', '  first  ', '#e6194b')
    expect(next.layers).toEqual([{ id: 'L_new', name: 'first', color: '#e6194b', unlisted: false, signs: [] }])
    const xml = serializeGePage(next)
    expect(xml).toContain('<change xml:id="ch_L_new" n="first"/>')
    expect(xml).toContain('<rendition xml:id="r_L_new" scheme="css">color: #e6194b</rendition>')
    expect(xml).toContain('<zone type="layer" xml:id="L_new" n="first" change="#ch_L_new" rendition="#r_L_new"/>')
    const reopened = openGePage(xml)
    expect(reopened.ok && reopened.editable).toBe(true)
    expect(EMPTY.layers).toEqual([])
  })

  it('does not add a layer whose id is taken by a layer or a sign', () => {
    expect(addLayer(PAGE, 'L_a', 'x')).toBe(PAGE)
    expect(addLayer(PAGE, 'z1', 'x')).toBe(PAGE)
  })

  it('renames, recolours and lists a layer; the stage follows the name', () => {
    let next = updateLayer(PAGE, 'L_b', { name: ' stage <2> & "b" ', color: ' red ' })
    expect(next.layers[1]).toMatchObject({ name: 'stage <2> & "b"', color: 'red' })
    expect(next.layers[0]).toBe(PAGE.layers[0])
    const xml = serializeGePage(next)
    expect(xml).toContain('<change xml:id="ch_L_b" n="stage &lt;2&gt; &amp; &quot;b&quot;"/>')
    const reopened = openGePage(xml)
    expect(reopened.ok && reopened.editable).toBe(true)
    if (reopened.ok) expect(reopened.page.layers[1]).toMatchObject({ name: 'stage <2> & "b"', color: 'red' })

    next = updateLayer(next, 'L_b', { color: '' })
    expect(next.layers[1].color).toBeUndefined()
    expect(serializeGePage(next)).not.toContain('r_L_b')

    next = updateLayer({ ...PAGE, layers: [{ ...PAGE.layers[0], unlisted: true }] }, 'L_a', { unlisted: false })
    expect(serializeGePage(next)).not.toContain('unlisted')
    expect(updateLayer(PAGE, 'nope', { name: 'x' })).toBe(PAGE)
  })

  it('reorders layers, and with them the order of writing stages', () => {
    const next = moveLayer(PAGE, 'L_b', -1)
    expect(next.layers.map((l) => l.id)).toEqual(['L_b', 'L_a'])
    const xml = serializeGePage(next)
    expect(xml.indexOf('ch_L_b" n=')).toBeLessThan(xml.indexOf('ch_L_a" n='))
    expect(xml.indexOf('xml:id="L_b"')).toBeLessThan(xml.indexOf('xml:id="L_a"'))
    expect(moveLayer(PAGE, 'L_a', -1)).toBe(PAGE)
    expect(moveLayer(PAGE, 'L_b', 1)).toBe(PAGE)
  })

  it('deletes only an empty layer that no sign names', () => {
    const withEmpty = addLayer(PAGE, 'L_c', 'c')
    expect(layerDeleteBlock(withEmpty, 'L_a')).toBe('signs')
    expect(deleteLayer(withEmpty, 'L_a')).toBe(withEmpty)
    expect(layerDeleteBlock(withEmpty, 'L_c')).toBeNull()
    expect(deleteLayer(withEmpty, 'L_c').layers.map((l) => l.id)).toEqual(['L_a', 'L_b'])

    const named = updateSign(withEmpty, 'z1', {})
    const referencing: GePage = {
      ...named,
      layers: named.layers.map((l) => (l.id === 'L_a' ? { ...l, signs: [sign('z1', 'one', { corresp: 'L_c' })] } : l)),
    }
    expect(layerDeleteBlock(referencing, 'L_c')).toBe('referenced')
    expect(deleteLayer(referencing, 'L_c')).toBe(referencing)
  })

  it('moves a sign to the end of another layer, dropping @corresp only when it named that layer', () => {
    const next = moveSignToLayer(PAGE, 'z1', 'L_b')
    expect(next.layers[0].signs.map((s) => s.id)).toEqual(['z2', 'z3'])
    expect(next.layers[1].signs.map((s) => s.id)).toEqual(['z4', 'z1'])

    const disagreeing: GePage = {
      ...PAGE,
      layers: [
        { ...PAGE.layers[0], signs: [sign('z1', 'one', { corresp: 'L_b' }), sign('z2', 'two', { corresp: 'L_x' })] },
        PAGE.layers[1],
      ],
    }
    const a = moveSignToLayer(disagreeing, 'z1', 'L_b')
    expect(a.layers[1].signs[1].corresp).toBeUndefined()
    expect(disagreeing.layers[0].signs[0].corresp).toBe('L_b')
    const b = moveSignToLayer(disagreeing, 'z2', 'L_b')
    expect(b.layers[1].signs[1].corresp).toBe('L_x')

    expect(moveSignToLayer(PAGE, 'z1', 'L_a')).toBe(PAGE)
    expect(moveSignToLayer(PAGE, 'z1', 'nope')).toBe(PAGE)
    expect(moveSignToLayer(PAGE, 'nope', 'L_b')).toBe(PAGE)
  })

  it('gives new layers an unused id and colour', () => {
    const ids = ['taken', 'fresh']
    expect(newLayerId(new Set(['L_taken']), () => ids.shift()!)).toBe('L_fresh')
    expect(newLayerId(new Set())).toMatch(/^L_./) // crypto.randomUUID is stubbed in vitest.setup.js
    expect(nextLayerColor(EMPTY)).toBe(LAYER_COLORS[0])
    expect(nextLayerColor(addLayer(EMPTY, 'L_x', 'x', LAYER_COLORS[0].toUpperCase()))).toBe(LAYER_COLORS[1])
  })
})

describe('batch sign operations', () => {
  it('moves multiple signs to another layer preserving order', () => {
    const next = moveSignsToLayer(PAGE, new Set(['z1', 'z3']), 'L_b')
    expect(next.layers[0].signs.map((s) => s.id)).toEqual(['z2'])
    expect(next.layers[1].signs.map((s) => s.id)).toEqual(['z4', 'z1', 'z3'])
    expect(moveSignsToLayer(PAGE, new Set(['z4']), 'L_b')).toBe(PAGE)
  })

  it('adds tags to multiple signs without duplicating existing tags', () => {
    const next = addTagsToSigns(PAGE, new Set(['z1', 'z4']), ['#A', '#C'])
    expect(next.layers[0].signs[0].tags).toEqual(['#A', '#C'])
    expect(next.layers[0].signs[1].tags).toEqual([])
    expect(next.layers[1].signs[0].tags).toEqual(['#A', '#C'])
  })

  it('deletes multiple signs at once and removes them from baselines', () => {
    const withLines: GePage = {
      ...PAGE,
      lines: [{ id: 'ln_1', n: '1', baseline: [[0, 10], [100, 10]], words: [{ signId: 'z1' }, { signId: 'z2' }] }],
    }
    const next = deleteSigns(withLines, new Set(['z1', 'z4']))
    expect(next.layers[0].signs.map((s) => s.id)).toEqual(['z2', 'z3'])
    expect(next.layers[1].signs).toEqual([])
    expect(next.lines?.[0].words.map((w) => w.signId)).toEqual(['z2'])
  })

  it('inserts a new sign right after afterSignId when present in the target layer', () => {
    const shape = { kind: 'rect' as const, ulx: 1, uly: 2, lrx: 3, lry: 4 }
    const next = addSign(PAGE, 'L_a', shape, 'z_new', 'z1')
    expect(next.layers[0].signs.map((s) => s.id)).toEqual(['z1', 'z_new', 'z2', 'z3'])
    // Falls back to end when afterSignId is in another layer or absent
    const end = addSign(PAGE, 'L_a', shape, 'z_end', 'z4')
    expect(end.layers[0].signs.map((s) => s.id)).toEqual(['z1', 'z2', 'z3', 'z_end'])
  })

  it('jumps a single sign or multiple signs to a target index inside a layer', () => {
    const jumped = moveSignToIndex(PAGE, 'z3', 0)
    expect(jumped.layers[0].signs.map((s) => s.id)).toEqual(['z3', 'z1', 'z2'])
    expect(moveSignToIndex(PAGE, 'z1', 0)).toBe(PAGE)

    const batchMoved = moveSignsToIndex(PAGE, 'L_a', new Set(['z1', 'z3']), 1)
    expect(batchMoved.layers[0].signs.map((s) => s.id)).toEqual(['z2', 'z1', 'z3'])
  })

  it('appends a note to multiple signs at once', () => {
    const next = addNoteToSigns(PAGE, new Set(['z1', 'z4']), ' 共通の注記 ')
    expect(next.layers[0].signs[0].notes).toEqual(['共通の注記'])
    expect(next.layers[0].signs[1].notes).toEqual([])
    expect(next.layers[1].signs[0].notes).toEqual(['n', '共通の注記'])
    expect(addNoteToSigns(PAGE, new Set(['z1']), '   ')).toBe(PAGE)
  })
})

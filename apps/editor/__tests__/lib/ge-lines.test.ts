import { describe, expect, it } from 'vitest'
import {
  addLine,
  addWordToLine,
  applyProposedLines,
  DEFAULT_TYPESET_FONT_SIZE,
  defaultTypesetFontSize,
  deleteLine,
  detectLineOverlaps,
  effectiveFontSize,
  findCandidateSignsForBaseline,
  lineOfSign,
  moveLine,
  moveWordInLine,
  newLineId,
  proposeBaselines,
  removeWordFromLine,
  renumberLines,
  setPageFontSize,
  toggleWordInLine,
  updateLine,
  updateLineWord,
  wordDisplayX,
} from '@/lib/ge-lines'
import { addSign, deleteSign, idsOnPage, updateSign } from '@/lib/ge-edit'
import { openGePage, serializeGePage, type GePage, type GeSign } from '@/lib/ge-profile'

const rectSign = (id: string, text: string, ulx: number, uly: number, lrx: number, lry: number, extra: Partial<GeSign> = {}): GeSign => ({
  id,
  shape: { kind: 'rect', ulx, uly, lrx, lry },
  text,
  tags: [],
  notes: [],
  ...extra,
})

const PAGE: GePage = {
  title: 'Rousseau f. 1r',
  authority: 'GE Editor',
  idno: 'ms/f1r',
  sourceDesc: 'Transcribed in GE Editor.',
  graphic: 'https://example.org/iiif/p1/full/full/0/default.jpg',
  width: 1000,
  height: 1500,
  layers: [
    {
      id: 'L_1',
      name: 'First',
      color: '#e6194b',
      unlisted: false,
      signs: [
        rectSign('z_1', 'rien', 100, 150, 200, 195),
        rectSign('z_2', 'de', 220, 152, 280, 194),
        rectSign('z_3', 'plus', 100, 260, 210, 305),
        {
          id: 'z_strike',
          shape: { kind: 'polyline', points: [[100, 175], [200, 175]] },
          text: 'line_strike',
          isLabel: true,
          tags: [],
          notes: [],
        },
      ],
    },
    {
      id: 'L_2',
      name: 'Second',
      color: '#4363d8',
      unlisted: false,
      signs: [rectSign('z_4', 'bon', 300, 148, 390, 192)],
    },
  ],
}

describe('findCandidateSignsForBaseline', () => {
  it('picks visible non-label signs crossing or just above the baseline, left to right', () => {
    const visible = new Set(['L_1', 'L_2'])
    // Baseline at y=198 (just below boxes ending at 192..195, within margin) across x=90..400.
    expect(findCandidateSignsForBaseline(PAGE, visible, 90, 400, 198)).toEqual(['z_1', 'z_2', 'z_4'])
    // Reversed x endpoints still work left-to-right.
    expect(findCandidateSignsForBaseline(PAGE, visible, 400, 90, 198)).toEqual(['z_1', 'z_2', 'z_4'])
    // Hiding L_2 excludes z_4.
    expect(findCandidateSignsForBaseline(PAGE, new Set(['L_1']), 90, 400, 198)).toEqual(['z_1', 'z_2'])
    // Signs already in a line are not taken again.
    const withLine = addLine(PAGE, 'ln_1', [[90, 198], [400, 198]], ['z_1'])
    expect(findCandidateSignsForBaseline(withLine, visible, 90, 400, 198)).toEqual(['z_2', 'z_4'])
  })
})

describe('line CRUD and ordering', () => {
  it('inserts lines in top-to-bottom order, filters invalid words, and round-trips as profile v2', () => {
    let p = addLine(PAGE, 'ln_2', [[90, 305], [300, 305]], ['z_3', 'z_strike', 'z_missing'])
    p = addLine(p, 'ln_1', [[400.4, 195.6], [89.6, 195.6]], ['z_1', 'z_2', 'z_1'])
    expect(p.lines?.map((l) => l.id)).toEqual(['ln_1', 'ln_2'])
    expect(p.lines?.[0].baseline).toEqual([[90, 196], [400, 196]])
    expect(p.lines?.[0].words).toEqual([{ signId: 'z_1' }, { signId: 'z_2' }])
    expect(p.lines?.[1].words).toEqual([{ signId: 'z_3' }])
    expect(idsOnPage(p).has('ln_1')).toBe(true)

    const xml = serializeGePage(p)
    expect(xml).toContain('version="2"')
    const opened = openGePage(xml)
    expect(opened).toMatchObject({ ok: true, editable: true })
  })

  it('renumbers top-to-bottom and moves/deletes lines without touching signs', () => {
    let p = addLine(PAGE, 'ln_b', [[90, 305], [300, 305]], ['z_3'], '9')
    p = addLine(p, 'ln_a', [[90, 195], [300, 195]], ['z_1'], '5')
    p = moveLine(p, 'ln_a', 1)
    expect(p.lines?.map((l) => l.id)).toEqual(['ln_b', 'ln_a'])
    p = renumberLines(p)
    expect(p.lines?.map((l) => [l.id, l.n])).toEqual([
      ['ln_a', '1'],
      ['ln_b', '2'],
    ])
    p = deleteLine(p, 'ln_a')
    expect(p.lines?.map((l) => l.id)).toEqual(['ln_b'])
    // Signs in L_1 are untouched.
    expect(p.layers[0].signs.map((s) => s.id)).toEqual(['z_1', 'z_2', 'z_3', 'z_strike'])
    p = deleteLine(p, 'ln_b')
    expect(p.lines).toBeUndefined()
  })

  it('updates line number, font size and baseline', () => {
    let p = addLine(PAGE, 'ln_1', [[90, 195], [300, 195]], ['z_1'])
    p = updateLine(p, 'ln_1', { n: ' 1bis ', fontSize: 32, baseline: [[-10, 210], [1200, 210]] })
    expect(p.lines?.[0]).toMatchObject({
      n: '1bis',
      fontSize: 32,
      baseline: [[0, 210], [1000, 210]],
    })
    p = updateLine(p, 'ln_1', { fontSize: null })
    expect(p.lines?.[0].fontSize).toBeUndefined()
  })

  it('generates unique line ids with ln_ prefix', () => {
    const taken = new Set(['ln_aaaaaaaa'])
    const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]
    let k = 0
    const id = newLineId(taken, () => seq[k++] ?? 0.5)
    expect(id).toMatch(/^ln_[a-z0-9]{8}$/)
    expect(id).not.toBe('ln_aaaaaaaa')
  })
})

describe('word membership, typeset position/size and overlap detection', () => {
  it('adds, toggles, reorders and removes words while enforcing one-sign-one-line', () => {
    let p = addLine(PAGE, 'ln_1', [[90, 195], [400, 195]], ['z_4'])
    p = addLine(p, 'ln_2', [[90, 305], [400, 305]], [])
    // Adding z_1 inserts before z_4 because z_1.x (100) < z_4.x (300).
    p = addWordToLine(p, 'ln_1', 'z_1')
    expect(p.lines?.[0].words.map((w) => w.signId)).toEqual(['z_1', 'z_4'])
    // Cannot add a sign that is already in ln_1 to ln_2.
    expect(addWordToLine(p, 'ln_2', 'z_1')).toBe(p)
    // Cannot add a label sign.
    expect(addWordToLine(p, 'ln_1', 'z_strike')).toBe(p)
    // Shift-click toggle on same line removes; on unassigned adds; on another line's sign does nothing.
    p = toggleWordInLine(p, 'ln_1', 'z_2')
    expect(p.lines?.[0].words.map((w) => w.signId)).toEqual(['z_1', 'z_2', 'z_4'])
    expect(toggleWordInLine(p, 'ln_2', 'z_2')).toBe(p)
    p = moveWordInLine(p, 'ln_1', 'z_2', -1)
    expect(p.lines?.[0].words.map((w) => w.signId)).toEqual(['z_2', 'z_1', 'z_4'])
    p = removeWordFromLine(p, 'ln_1', 'z_2')
    expect(p.lines?.[0].words.map((w) => w.signId)).toEqual(['z_1', 'z_4'])
    expect(lineOfSign(p, 'z_1')?.id).toBe('ln_1')
    expect(lineOfSign(p, 'z_2')).toBeUndefined()
  })

  it('sets and resets ulx and font sizes across page / line / word', () => {
    let p = addLine(PAGE, 'ln_1', [[90, 195], [400, 195]], ['z_1', 'z_2'])
    expect(defaultTypesetFontSize({ ...PAGE, layers: [] })).toBe(DEFAULT_TYPESET_FONT_SIZE)
    expect(effectiveFontSize(p, p.lines![0], p.lines![0].words[0])).toBe(defaultTypesetFontSize(p))
    p = setPageFontSize(p, 44)
    expect(effectiveFontSize(p, p.lines![0], p.lines![0].words[0])).toBe(44)
    p = updateLine(p, 'ln_1', { fontSize: 36 })
    expect(effectiveFontSize(p, p.lines![0], p.lines![0].words[0])).toBe(36)
    p = updateLineWord(p, 'ln_1', 'z_2', { ulx: 245.7, fontSize: 28 })
    expect(p.lines![0].words[1]).toEqual({ signId: 'z_2', ulx: 246, fontSize: 28 })
    expect(effectiveFontSize(p, p.lines![0], p.lines![0].words[1])).toBe(28)
    expect(wordDisplayX(p.lines![0].words[1], PAGE.layers[0].signs[1])).toBe(246)
    const opened = openGePage(serializeGePage(p))
    expect(opened).toMatchObject({ ok: true, editable: true })

    // Reset ulx and fontSize, and ensure tiny values rounding to 0 are cleared instead of writing 0px.
    p = setPageFontSize(p, 0.04)
    expect(p.typesetFontSize).toBeUndefined()
    p = updateLine(p, 'ln_1', { fontSize: 0.04 })
    expect(p.lines![0].fontSize).toBeUndefined()
    p = updateLineWord(p, 'ln_1', 'z_2', { ulx: null, fontSize: 0.04 })
    expect(p.lines![0].words[1]).toEqual({ signId: 'z_2' })
    expect(wordDisplayX(p.lines![0].words[1], PAGE.layers[0].signs[1])).toBe(220)
  })

  it('detects overlapping words without moving them', () => {
    // Fixed measure: 20px per character regardless of fontSize.
    const measure = (text: string) => text.length * 20
    let p = addLine(PAGE, 'ln_1', [[90, 195], [400, 195]], ['z_1', 'z_2', 'z_4'])
    // z_1 ("rien", len 4 -> 80px) at 100..180; z_2 ("de", len 2 -> 40px) at 220..260; z_4 ("bon", len 3 -> 60px) at 300..360 -> no overlap.
    expect([...detectLineOverlaps(p, p.lines![0], measure)]).toEqual([])
    // Move z_2 left to x=160 -> overlaps z_1 (100..180).
    p = updateLineWord(p, 'ln_1', 'z_2', { ulx: 160 })
    expect(detectLineOverlaps(p, p.lines![0], measure)).toEqual(new Set(['z_1', 'z_2']))
  })

  it('removes a sign from lines when deleted or marked as label, and defaults new polylines to label', () => {
    let p = addLine(PAGE, 'ln_1', [[90, 195], [400, 195]], ['z_1', 'z_2'])
    p = updateSign(p, 'z_1', { isLabel: true })
    expect(p.lines?.[0].words.map((w) => w.signId)).toEqual(['z_2'])
    p = deleteSign(p, 'z_2')
    expect(p.lines?.[0].words).toEqual([])
    p = addSign(p, 'L_1', { kind: 'polyline', points: [[10, 10], [50, 10]] }, 'z_new_line')
    expect(p.layers[0].signs.find((s) => s.id === 'z_new_line')?.isLabel).toBe(true)
    expect(openGePage(serializeGePage(p))).toMatchObject({ ok: true, editable: true })
  })

  it('proposes baselines from existing boxes, separating interlinear replacements and skipping labels', () => {
    const withInterlinear: GePage = {
      ...PAGE,
      layers: [
        PAGE.layers[0],
        {
          ...PAGE.layers[1],
          signs: [
            ...PAGE.layers[1].signs,
            rectSign('z_above', 'juste', 100, 100, 195, 142),
          ],
        },
      ],
    }
    const props = proposeBaselines(withInterlinear, new Set(['L_1', 'L_2']))
    // 3 lines: interlinear (z_above), line 1 (z_1, z_2, z_4), line 2 (z_3); z_strike excluded.
    expect(props.map((pr) => pr.wordSignIds)).toEqual([['z_above'], ['z_1', 'z_2', 'z_4'], ['z_3']])
    const applied = applyProposedLines(withInterlinear, props)
    expect(applied.lines?.map((l) => l.n)).toEqual(['1', '2', '3'])
    expect(openGePage(serializeGePage(applied))).toMatchObject({ ok: true, editable: true })
  })
})

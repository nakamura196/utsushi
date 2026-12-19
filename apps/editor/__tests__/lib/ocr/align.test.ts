import { placeLines, similarity } from '@/lib/ocr/align'
import type { OcrDetection } from '@/lib/ocr/types'

const at = (x: number, text: string): OcrDetection => ({ box: [x, 0, 10, 100], text })

describe('similarity', () => {
  it('counts an Extension B glyph as one character', () => {
    expect(similarity('悉𡉈禪中', '悉在禪中')).toBe(0.75)
  })
  it('is 0 for empty text', () => {
    expect(similarity('', '')).toBe(0)
  })
})

describe('placeLines', () => {
  it('takes the box of the line that reads alike, keeping the order of the text', () => {
    const { lines: out, unused } = placeLines(['顰蹙', '毗賔切蹙子六', '切顰蹙愁貌'], [
      at(1, '切顰感愁貌'),
      at(2, '17012345678'),
      at(3, '毗賓切蹙子六'),
      at(4, '顰蹙'),
    ])
    expect(out.map((d) => [d.text, d.box?.[0]])).toEqual([
      ['顰蹙', 4],
      ['毗賔切蹙子六', 3],
      ['切顰蹙愁貌', 1],
    ])
    expect(unused.map((d) => d.text)).toEqual(['17012345678'])
  })

  it('leaves a line without a counterpart unplaced instead of dropping it', () => {
    expect(placeLines(['重擔', '五陰重擔也'], [at(1, '五陰重擔也')]).lines).toEqual([
      { text: '重擔', box: null },
      { text: '五陰重擔也', box: [1, 0, 10, 100] },
    ])
  })

  it('gives repeated text the boxes in page order, each used once', () => {
    const { lines: out } = placeLines(['音', '甲乙丙', '音'], [at(1, '音'), at(2, '甲乙丙'), at(3, '音')])
    expect(out.map((d) => d.box?.[0])).toEqual([1, 2, 3])
  })

  it('looks for a short line only between the long lines around it', () => {
    // The second 「四十」 was not found by the other engine. The box of the third,
    // past the next long line, is not its box.
    const { lines: out } = placeLines(
      ['曩莫三滿多', '四十', '沒馱喃唵', '四十', '薩嚩怛他', '四十'],
      [at(1, '曩莫三滿多'), at(2, '四十'), at(3, '沒馱喃唵'), at(5, '薩嚩怛他'), at(6, '四十')],
    )
    expect(out.map((d) => d.box?.[0])).toEqual([1, 2, 3, undefined, 5, 6])
  })

  it('does not let a better match elsewhere take a line out of order', () => {
    const { lines: out } = placeLines(
      ['二合引', '曩莫三滿多', '二合引'],
      [at(1, '二合'), at(2, '曩莫三滿多'), at(3, '二合引')],
    )
    expect(out.map((d) => d.box?.[0])).toEqual([1, 2, 3])
  })

  it('places a line read in another order if there is only one place for it', () => {
    const { lines: out } = placeLines(
      ['甲乙丙丁戊', '己庚辛壬', '音', '音'],
      [at(1, '己庚辛壬'), at(2, '音'), at(3, '甲乙丙丁戊')],
    )
    expect(out.map((d) => d.box?.[0])).toEqual([3, 1, undefined, undefined])
  })
})

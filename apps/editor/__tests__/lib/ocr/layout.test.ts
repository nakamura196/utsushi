import { refineLayout, type GrayImage, type LayoutOptions } from '@/lib/ocr/layout'
import type { OcrDetection } from '@/lib/ocr/types'

const W = 80 // width of a column
const CELL = 70 // height of a character
const PAPER = 190

/** What stands in each cell of a column: a character, a small gloss on the right, a
 *  full-size 十, a 一, or nothing. */
type Cell = 'char' | 'gloss' | 'ten' | 'one' | 'empty'

function draw(columns: Cell[][], specks: [number, number][] = []) {
  const width = columns.length * 100 + 20
  const height = Math.max(...columns.map((c) => c.length)) * CELL + 40
  const data = new Uint8Array(width * height).fill(PAPER)
  const ink = (x: number, y: number, w: number, h: number) => {
    for (let r = y; r < y + h; r++) data.fill(40, r * width + x, r * width + x + w)
  }
  const boxes = columns.map((cells, n): [number, number, number, number] => {
    const x = 10 + n * 100
    cells.forEach((cell, i) => {
      const y = 20 + i * CELL
      if (cell === 'char') {
        // Strokes in every row of both halves, with more paper than ink, as in print.
        for (const at of [12, 38, 60]) ink(x + at, y + 3, 6, 64)
        for (const at of [3, 33, 61]) ink(x + 12, y + at, 54, 6)
      }
      if (cell === 'gloss') ink(x + 46, y + 10, 28, 48)
      if (cell === 'one') ink(x + 8, y + 32, 64, 6)
      if (cell === 'ten') {
        ink(x + 8, y + 28, 64, 6)
        ink(x + 38, y + 3, 7, 64)
      }
    })
    return [x, 20, W, cells.length * CELL]
  })
  for (const [x, y] of specks) ink(x, y, 6, 2)
  const image: GrayImage = { width, height, data }
  return { image, boxes }
}

const cells = (text: string, marks: Record<string, Cell> = {}): Cell[] =>
  Array.from(text, (c) => marks[c] ?? 'char')

function refine(columns: Cell[][], texts: string[], options: Partial<LayoutOptions>, specks?: [number, number][]) {
  const { image, boxes } = draw(columns, specks)
  const detections: OcrDetection[] = texts.map((text, i) => ({ text, box: boxes[i] }))
  return refineLayout(detections, image, { glosses: false, spaces: 'ignore', ...options })
}
const textsOf = (d: OcrDetection[]) => d.map((x) => x.text)

describe('single glosses', () => {
  it('cuts a small character on the right half out of the line, with a box of its own', () => {
    const out = refine([cells('多引閇肆', { 引: 'gloss' })], ['多引閇肆'], { glosses: true })
    expect(textsOf(out)).toEqual(['多', '引', '閇肆'])
    const [before, gloss, after] = out.map((d) => d.box!)
    expect(gloss).toEqual([50, 20 + CELL + 10, W / 2, 48])
    expect(before[1] + before[3]).toBeLessThanOrEqual(gloss[1])
    expect(after[1]).toBeGreaterThanOrEqual(gloss[1] + gloss[3])
    expect(after[1] + after[3]).toBe(20 + 4 * CELL)
  })

  it('finds several, also at the start of a line', () => {
    const out = refine([cells('四囉乞沙上喃十', { 四: 'gloss', 上: 'gloss', 十: 'gloss' })], ['四囉乞沙上喃十'], { glosses: true })
    expect(textsOf(out)).toEqual(['四', '囉乞沙', '上', '喃', '十'])
  })

  it('leaves full-size numbers in the line', () => {
    const text = '菩薩十地一切'
    expect(textsOf(refine([cells(text, { 十: 'ten', 一: 'one' })], [text], { glosses: true }))).toEqual([text])
  })

  it('leaves a small character alone that is not a usual gloss', () => {
    const text = '多羅閇肆'
    expect(textsOf(refine([cells(text, { 羅: 'gloss' })], [text], { glosses: true }))).toEqual([text])
  })

  it('leaves a line whose text does not fit its box', () => {
    const text = '多引閇肆'
    const wrong = '多引閇肆薩婆阿蘇囉曩'
    const columns = [cells('薩婆阿蘇'), cells('薩婆阿蘇'), cells(text, { 引: 'gloss' })]
    expect(textsOf(refine(columns, ['薩婆阿蘇', '薩婆阿蘇', wrong], { glosses: true }))).toEqual(['薩婆阿蘇', '薩婆阿蘇', wrong])
  })
})

describe('empty spaces', () => {
  const verse: Cell[] = [...cells('及父咸恭敬'), 'empty', ...cells('刪闍耶夜义'), 'empty', ...cells('及諸勝軍旅')]
  const text = '及父咸恭敬刪闍耶夜义及諸勝軍旅'

  it('are ignored unless asked for', () => {
    expect(textsOf(refine([verse], [text], { glosses: true }))).toEqual([text])
  })

  it('become full-width spaces', () => {
    const out = refine([verse], [text], { spaces: 'space' })
    expect(textsOf(out)).toEqual(['及父咸恭敬　刪闍耶夜义　及諸勝軍旅'])
    expect(out[0].box).toEqual([10, 20, W, 17 * CELL])
  })

  it('split the line and its box', () => {
    const out = refine([verse], [text], { spaces: 'split' })
    expect(textsOf(out)).toEqual(['及父咸恭敬', '刪闍耶夜义', '及諸勝軍旅'])
    const [a, b] = out.map((d) => d.box!)
    expect(b[1] - (a[1] + a[3])).toBeGreaterThan(CELL * 0.9)
  })

  it('are found in spite of a speck of dirt', () => {
    const out = refine([verse], [text], { spaces: 'space' }, [[45, 20 + 5 * CELL + 30]])
    expect(textsOf(out)).toEqual(['及父咸恭敬　刪闍耶夜义　及諸勝軍旅'])
  })

  it('are not seen around 一 or a gloss, nor at the ends of the line', () => {
    const line: Cell[] = ['empty', ...cells('多引一切肆', { 引: 'gloss', 一: 'one' }), 'empty']
    expect(textsOf(refine([line], ['多引一切肆'], { spaces: 'space' }))).toEqual(['多引一切肆'])
  })

  it('and glosses can be cut in the same line', () => {
    const line: Cell[] = [...cells('多引閇肆', { 引: 'gloss' }), 'empty', ...cells('薩那')]
    const out = refine([line], ['多引閇肆薩那'], { glosses: true, spaces: 'space' })
    expect(textsOf(out)).toEqual(['多', '引', '閇肆　薩那'])
  })
})

it('leaves lines without a box, level lines and gloss lines as they are', () => {
  const { image, boxes } = draw([cells('薩婆阿蘇')])
  const detections: OcrDetection[] = [
    { text: '薩婆阿蘇', box: boxes[0] },
    { text: '二引', box: null },
    { text: '二引', box: [0, 0, 90, 30] },
    { text: '二引', box: [50, 20, 30, 140] },
  ]
  expect(refineLayout(detections, image, { glosses: true, spaces: 'split' })).toEqual(detections)
})

import { formatPages, judgeReading, pagesWithText, parsePages, withoutFurniture } from '@/lib/ocr/batch'
import { replacePageWithOcr } from '@/lib/ocr/apply'
import type { TEIDocument, TEILine, TEIPage, TEIZone } from '@tei-iiif-editor/shared-types'

const zone = (id: string, ulx: number, uly: number, lrx: number, lry: number): TEIZone => ({ id, ulx, uly, lrx, lry })
const line = (id: string, text: string, extra: Partial<TEILine> = {}): TEILine => ({
  id, corresp: `#z-${id}`, n: '', type: 'line', text, ...extra,
})
const page = (lines: TEILine[], zones: TEIZone[] = []): TEIPage => ({
  id: 'p', n: '1', ulx: 0, uly: 0, lrx: 100, lry: 100, zones, lines,
})
const det = (text: string, box: [number, number, number, number] | null = [0, 0, 5, 5]) => ({ text, box })

describe('parsePages', () => {
  it.each([
    ['1-3, 7', [1, 2, 3, 7]],
    ['7,1 - 3', [1, 2, 3, 7]],
    ['２〜４、２', [2, 3, 4]],
    ['5', [5]],
  ])('reads %s', (spec, pages) => expect(parsePages(spec, 10)).toEqual(pages))
  it.each(['', '0', '11', '3-1', 'a', '1-', '1.5'])('refuses "%s"', (spec) => expect(parsePages(spec, 10)).toBeNull())
  it('goes back and forth', () => expect(formatPages([1, 2, 3, 7, 9, 10])).toBe('1-3, 7, 9-10'))
})

it('finds text that runs over a line break', () => {
  expect(pagesWithText([page([line('a', '卷末音'), line('b', '釋')]), page([line('a', '如是')])], '音釋')).toEqual([1])
})

describe('judgeReading', () => {
  const old = page([line('a', '一二三四五六七八九十一二三四五六七八九十')])
  it('keeps the old text when nothing usable was read', () => {
    expect(judgeReading(old, { text: '', detections: [] }).usable).toBe(false)
    const check = { placed: 0, unplaced: 1, plainLines: 1, plainChars: 1, problems: ['runaway'] }
    expect(judgeReading(old, { text: '', detections: [det('一')], check }).usable).toBe(false)
  })
  it('points out what to look at', () => {
    const r = judgeReading(old, { text: '', detections: [det('一二三', null)], missed: ['四'] })
    expect(r).toEqual({
      usable: true,
      notes: [{ key: 'missed', lines: ['四'] }, { key: 'unplaced', count: 1 }, { key: 'length', before: 20, after: 3 }],
    })
  })
})

it('does not report what is in every photograph', () => {
  const missed = (...lines: string[]) => ({ notes: [{ key: 'missed' as const, lines }] })
  const label = '酉蓮社所蔵'
  expect(withoutFurniture([missed(label), missed(label, '脱行'), missed(label)]).map((o) => o.notes)).toEqual([
    [], [{ key: 'missed', lines: ['脱行'] }], [],
  ])
})

describe('replacePageWithOcr', () => {
  const created = [
    { zone: zone('n1', 80, 0, 90, 50), line: line('n1', '音釋', { corresp: '#n1' }) },
    { zone: zone('n2', 60, 0, 70, 50), line: line('n2', '新', { corresp: '#n2' }) },
    { zone: null, line: line('n3', '位置無し', { corresp: '' }) },
  ]
  const doc = {
    pages: [
      page(
        [line('a', '音釈', { type: 'onshaku', subtype: 'head' }), line('b', '舊'), line('c', '刊記', { type: 'imprint' })],
        [zone('z-a', 80, 0, 90, 48), zone('z-b', 60, 0, 70, 50), zone('z-c', 0, 0, 10, 50)],
      ),
      page([line('x', '次')]),
    ],
  } as unknown as TEIDocument

  it('replaces the page, carries types over by position and counts the lost ones', () => {
    const { doc: next, lostTypes } = replacePageWithOcr(doc, 0, created)
    expect(next.pages[0].zones.map((z) => z.id)).toEqual(['n1', 'n2'])
    expect(next.pages[0].lines.map((l) => [l.text, l.type, l.subtype])).toEqual([
      ['音釋', 'onshaku', 'head'], ['新', 'line', undefined], ['位置無し', 'line', undefined],
    ])
    expect(lostTypes).toBe(1)
    expect(next.pages[1]).toBe(doc.pages[1])
  })
  it('leaves the page alone when nothing was read', () => {
    expect(replacePageWithOcr(doc, 0, []).doc).toBe(doc)
  })
})

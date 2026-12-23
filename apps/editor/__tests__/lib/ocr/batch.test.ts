import { compareLines, formatPages, judgeReading, needsConsent, lostLines, pagesWithText, parsePages, pickLines, withoutFurniture } from '@/lib/ocr/batch'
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
    const r = judgeReading(old, { text: '', detections: [det('一二三', null)], missed: ['版心'] })
    expect(r).toEqual({
      usable: true,
      notes: [
        { key: 'lost', lines: ['一二三四五六七八九十一二三四五六七八九十'], zoneIds: ['z-a'] },
        { key: 'missed', lines: ['版心'] },
        { key: 'unframed', count: 1 }, { key: 'length', before: 20, after: 3 }],
    })
  })
})

describe('a page that should stay as it is', () => {
  const full = (id: string) => page([line(id, '如是我聞一時佛在舍衛國')])
  const blank = page([])
  const read = (p: TEIPage, texts: (string | null)[], book?: TEIPage[]) =>
    judgeReading(p, { text: '', detections: texts.map((x) => (x === null ? det('如是我聞', null) : det(x))) }, book)
  const book = [full('a'), full('b'), full('c'), full('d'), blank]

  it('does not use a reading that is one character over and over', () => {
    expect(read(blank, ['三'.repeat(4096)])).toEqual({ usable: false, notes: [{ key: 'broken' }] })
    expect(read(blank, Array(20).fill('三')).usable).toBe(false)
    expect(read(full('a'), ['如是我聞' + '…'.repeat(40)]).usable).toBe(true) // leaders, not letters
  })
  it('holds back a blank leaf, but not the pages of a book still to be read', () => {
    expect(needsConsent(read(blank, ['酉'], book).notes)).toBe(true)
    expect(needsConsent(read(blank, ['酉'], [full('a'), blank, blank]).notes)).toBe(false)
    expect(needsConsent(read(blank, ['酉']).notes)).toBe(false)
  })
  it('holds back a page that would lose many regions, not one or two', () => {
    const p = page(Array.from({ length: 10 }, (_, i) => line(`${i}`, '如是我聞')))
    const texts = (unplaced: number) => Array.from({ length: 10 }, (_, i) => (i < unplaced ? null : '如是我聞'))
    expect(needsConsent(read(p, texts(2)).notes)).toBe(false)
    expect(needsConsent(read(p, texts(3)).notes)).toBe(true)
    const free = page(p.lines.map((l) => ({ ...l, corresp: '' })))
    expect(needsConsent(read(free, texts(10)).notes)).toBe(false) // no regions to lose
  })
})

describe('needsConsent', () => {
  const read = (old: string[], texts: string[], problems: string[] = []) =>
    judgeReading(page(old.map((x, i) => line(`${i}`, x))), {
      text: '', detections: texts.map((x) => det(x)),
      check: { placed: 1, unplaced: 0, plainLines: 1, plainChars: 1, problems },
    }).notes
  const kana = ['いろはにほへとちりぬるを', 'わかよたれそつねならむ', 'うゐのおくやまけふこえて', 'あさきゆめみしゑひもせす', 'むかしをとこありけりと']
  const latin = ['The text is encoded in TEI,', 'with one surface per page image', 'and one zone per recognized line.']
  it('holds for a line lost in any script', () => {
    expect(needsConsent(read(kana, kana.toSpliced(2, 1)))).toBe(true)
    expect(needsConsent(read(latin, latin.toSpliced(1, 1)))).toBe(true)
    expect(needsConsent(read(latin, latin))).toBe(false)
  })
  it('holds when many short lines are gone, but not when more was read', () => {
    const short = ['卷第一終', '音釋附後', '如是我聞', '一時佛在', '舍衛國中', '祇樹給孤']
    expect(needsConsent(read(short, short.slice(0, 1)))).toBe(true)
    expect(needsConsent(read(short, [...short, '獨園與大比丘衆']))).toBe(false)
  })
  it('holds when the engine says that it stopped part-way', () => {
    expect(needsConsent(read(kana, kana, ['stopped_early']))).toBe(true)
  })
})

describe('lostLines', () => {
  const now = page([line('a', '時魔恐怖而大驚怪自念言何所爲審是菩薩者欲'), line('b', '變化經卷第三如是我聞一時佛在'), line('c', '彷彿')])
  it('finds a long line the reading left out, and not a short one', () => {
    expect(lostLines(now, ['變化經卷第三如是我聞一時佛在']).map((l) => l.text)).toEqual(['時魔恐怖而大驚怪自念言何所爲審是菩薩者欲'])
  })
  it('is not fooled by the same phrases elsewhere on the page', () => {
    // 039-03, page 46: the two passages run parallel
    const a = ['其上復次目連於是三千大千刹土南方去是萬八', '千四天下世界名羅陀那三披有世界其世界有三']
    const b = '去是四天下二萬二千四天下其世界名羅陀那質'
    const p = page([...a, b, '多其世界有七寶黃金白銀瑠璃水精禍禍赤真珠'].map((t, i) => line(`${i}`, t)))
    expect(lostLines(p, [...a, '多其世界有七寶黃金白銀瑠璃水精碼碯赤眞珠']).map((l) => l.text)).toEqual([b])
  })
  it('ignores rulers and blanks', () => {
    expect(lostLines(page([line('a', '撮影…………………'), line('b', '□□□□□□□□□')]), ['別'])).toEqual([])
  })
  it('allows for other glyphs and other line breaks', () => {
    expect(lostLines(now, ['時魔恐怖而大驚恠自念言', '何所為審是菩薩者欲变化經', '卷苐三如是我聞一時佛在'])).toEqual([])
  })
})

describe('compareLines', () => {
  const texts = (side: { parts: { text: string }[] }[]) => side.map((l) => l.parts.map((p) => p.text).join(''))
  it('shows the spaces of either side without comparing them', () => {
    const [row] = compareLines(page([line('a', '及父咸恭敬 刪闍耶夜乂')]), ['及父咸恭敬　刪闍耶夜义'])
    expect(row.now[0].parts).toEqual([{ text: '及父咸恭敬 刪闍耶夜', same: true }, { text: '乂', same: false }])
    expect(row.reading[0].parts).toEqual([{ text: '及父咸恭敬　刪闍耶夜', same: true }, { text: '义', same: false }])
  })

  const shape = (rows: ReturnType<typeof compareLines>) => rows.map((r) => [texts(r.now), texts(r.reading), r.lost])
  it('puts lines side by side, with a gap where one was lost', () => {
    const lost = '時魔恐怖而大驚怪自念言'
    const rows = compareLines(page([line('a', '如是我聞'), line('b', lost), line('c', '一時佛在')]), ['如是我間', '一時佛在', '舍衞國'])
    expect(shape(rows)).toEqual([
      [['如是我聞'], ['如是我間'], false],
      [[lost], [], true],
      [['一時佛在'], ['一時佛在'], false],
      [[], ['舍衞國'], false],
    ])
    expect(rows[0].reading[0].parts).toEqual([{ text: '如是我', same: true }, { text: '間', same: false }])
    expect(rows[1].now[0].corresp).toBe('#z-b')
  })
  it('groups lines that were cut differently, and keeps every line', () => {
    const rows = compareLines(page([line('a', '音釋紺古暗切'), line('b', '含也謂')]), ['音釋', '紺古暗切', '含也', '謂'])
    expect(shape(rows)).toEqual([
      [['音釋紺古暗切'], ['音釋', '紺古暗切'], false],
      [['含也謂'], ['含也', '謂'], false],
    ])
  })
  // 017-01 p. 39 of 酉蓮社本: this went round for ever and froze the browser.
  it('ends when a stray line was read between two pieces of the last line', () => {
    const rows = compareLines(page([line('a', '薩婆若梵語也')]), ['薩婆若', '葦', '梵語也'])
    expect(shape(rows)).toEqual([
      [['薩婆若梵語也'], ['薩婆若'], false],
      [[], ['葦'], false],
      [[], ['梵語也'], false],
    ])
  })
  it('gives every line once and in order, however the two sides are cut', () => {
    let seed = 1
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    const some = () =>
      Array.from({ length: 1 + random(8) }, () => Array.from({ length: 1 + random(6) }, () => '切也音梵語此云'[random(7)]).join(''))
    for (let i = 0; i < 2000; i++) {
      const [now, read] = [some(), some()]
      const rows = compareLines(page(now.map((text, k) => line(`${k}`, text))), read)
      expect(rows.flatMap((r) => texts(r.now))).toEqual(now)
      expect(rows.flatMap((r) => texts(r.reading))).toEqual(read)
    }
  })
})

describe('pickLines', () => {
  // Lines 1 and 4 of the page have no text yet; the comparison does not show them.
  const now = page([line('a', '如是我聞'), line('b', ''), line('c', '時魔恐怖而大驚怪自念言'), line('d', '一時佛在'), line('e', '')])
  const read = ['如是我間', '一時佛在', '', '舍衞國']
  const rows = compareLines(now, read)
  const pick = (...kept: number[]) =>
    pickLines(rows, new Set(kept), now.lines.length, read.length).map((p) => `${p.from} ${p.index}`)

  it('is the whole reading, or the whole page, when one side is chosen throughout', () => {
    expect(pick()).toEqual(['reading 0', 'reading 1', 'reading 2', 'reading 3'])
    expect(pick(0, 1, 2, 3)).toEqual(['page 0', 'page 1', 'page 2', 'page 3', 'page 4'])
  })
  it('keeps chosen lines in place, and a line without text with the one before it', () => {
    expect(pick(1)).toEqual(['reading 0', 'page 2', 'reading 1', 'reading 2', 'reading 3'])
    expect(pick(0, 3)).toEqual(['page 0', 'page 1', 'reading 1', 'reading 2'])
  })
})

it('does not name a lost line twice', () => {
  const text = '時魔恐怖而大驚怪自念言何所爲審是菩薩者欲'
  const r = judgeReading(page([line('a', text)]), { text: '', detections: [det('別の行')], missed: [text.replace('爲', '為'), '版心'] })
  expect(r.notes.filter((n) => 'lines' in n)).toEqual([{ key: 'lost', lines: [text], zoneIds: ['z-a'] }, { key: 'missed', lines: ['版心'] }])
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

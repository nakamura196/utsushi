import type { TEIPage } from '@tei-iiif-editor/shared-types'
import { dropReadings, keepReadings, keptReadings, KEPT_READINGS_PREFIX } from '@/lib/ocr/kept-readings'

const page = (text: string, id = 'p'): TEIPage => ({
  id, n: '1', ulx: 0, uly: 0, lrx: 9, lry: 9, zones: [{ id: `z-${id}`, ulx: 0, uly: 0, lrx: 1, lry: 1 }],
  lines: [{ id: `l-${id}`, corresp: `#z-${id}`, n: '', type: 'line', text }],
})
const reading = (source: TEIPage, n = 1) => ({
  page: n, engineId: 'e', detections: [{ box: null, text: '字' }], notes: [], source,
})

/** A storage that holds `limit` characters. */
function small(limit: number) {
  const map = new Map<string, string>()
  return {
    get length() { return map.size },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => {
      const used = [...map].reduce((n, [key, value]) => n + (key === k ? 0 : value.length), 0)
      if (used + v.length > limit) throw new Error('QuotaExceededError')
      map.set(k, v)
    },
  }
}

beforeEach(() => localStorage.clear())

describe('kept readings', () => {
  it('come back for a page with the same text and regions, whatever its ids', () => {
    expect(keepReadings('a', [reading(page('文')), reading(page('句'), 2)])).toBe(true)
    expect(keptReadings('a', [page('文', 'new'), page('直した')]).map((r) => r.page)).toEqual([1])
    expect(keptReadings('b', [page('文')])).toEqual([])
    dropReadings('a')
    expect(keptReadings('a', [page('文')])).toEqual([])
  })

  it('are those of the three latest books', () => {
    const books = ['a', 'b', 'c', 'd']
    books.forEach((book, i) => keepReadings(book, [reading(page('文'))], localStorage, i + 1))
    expect(books.map((b) => keptReadings(b, [page('文')]).length)).toEqual([0, 1, 1, 1])
  })

  it('make room by dropping older books, and say so when that is not enough', () => {
    const probe = small(Infinity)
    keepReadings('a', [reading(page('文'))], probe, 1)
    const size = probe.getItem(`${KEPT_READINGS_PREFIX}a`)!.length
    const storage = small(size * 1.5)
    expect(keepReadings('a', [reading(page('文'))], storage, 1)).toBe(true)
    expect(keepReadings('b', [reading(page('文'))], storage, 2)).toBe(true)
    expect(keptReadings('a', [page('文')], storage)).toEqual([])
    expect(keptReadings('b', [page('文')], storage)).toHaveLength(1)
    expect(keepReadings('c', [reading(page('文'))], small(5), 3)).toBe(false)
  })

  it('are ignored when they cannot be understood', () => {
    localStorage.setItem(`${KEPT_READINGS_PREFIX}a`, '{"at":1,"readings":[{"page":1}]}')
    expect(keptReadings('a', [page('文')])).toEqual([])
  })
})

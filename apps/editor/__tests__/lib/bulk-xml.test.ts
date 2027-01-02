import {
  bulkDownloadZipName,
  findAdjacentBooks,
  selectBooksForDownload,
  sortBookPaths,
  validateXmlFilename,
} from '@/lib/bulk-xml'

describe('sortBookPaths & findAdjacentBooks', () => {
  it('sorts shelf numbers in natural order without mutating input', () => {
    const input = ['docs/017-10.xml', 'docs/017-02.xml', 'docs/017-01.xml', 'docs/017-02.xml']
    const snapshot = [...input]
    expect(sortBookPaths(input)).toEqual([
      'docs/017-01.xml',
      'docs/017-02.xml',
      'docs/017-10.xml',
    ])
    expect(input).toEqual(snapshot)
  })

  it('finds prev and next books in natural order (017-01 -> 017-02 -> 017-10)', () => {
    const paths = ['docs/017-10.xml', 'docs/017-01.xml', 'docs/017-02.xml']
    expect(findAdjacentBooks(paths, 'docs/017-02.xml')).toEqual({
      prev: 'docs/017-01.xml',
      next: 'docs/017-10.xml',
      index: 1,
      total: 3,
    })
  })

  it('handles first and last books', () => {
    const paths = ['docs/017-10.xml', 'docs/017-01.xml', 'docs/017-02.xml']
    expect(findAdjacentBooks(paths, 'docs/017-01.xml')).toEqual({
      prev: null,
      next: 'docs/017-02.xml',
      index: 0,
      total: 3,
    })
    expect(findAdjacentBooks(paths, 'docs/017-10.xml')).toEqual({
      prev: 'docs/017-02.xml',
      next: null,
      index: 2,
      total: 3,
    })
  })

  it('handles single-book list, missing currentPath, and empty list', () => {
    expect(findAdjacentBooks(['docs/001-01.xml'], 'docs/001-01.xml')).toEqual({
      prev: null,
      next: null,
      index: 0,
      total: 1,
    })
    expect(findAdjacentBooks(['docs/001-01.xml', 'docs/001-02.xml'], 'docs/999-01.xml')).toEqual({
      prev: null,
      next: null,
      index: -1,
      total: 2,
    })
    expect(findAdjacentBooks([], 'docs/001-01.xml')).toEqual({
      prev: null,
      next: null,
      index: -1,
      total: 0,
    })
  })

  it('handles Toyo Bunko style suffixes such as 054-05_1_ and 248-07(1)', () => {
    const paths = ['docs/054-05_1_.xml', 'docs/054-05.xml', 'docs/248-07(1).xml', 'docs/054-06.xml']
    expect(findAdjacentBooks(paths, 'docs/054-05_1_.xml')).toEqual({
      prev: 'docs/054-05.xml',
      next: 'docs/054-06.xml',
      index: 1,
      total: 4,
    })
  })
})

describe('validateXmlFilename', () => {
  it('accepts normal XML filenames including parentheses and underscores', () => {
    expect(validateXmlFilename('017-01.xml')).toEqual({ ok: true, bookName: '017-01' })
    expect(validateXmlFilename('248-07(1).xml')).toEqual({ ok: true, bookName: '248-07(1)' })
    expect(validateXmlFilename('054-05_1_.xml')).toEqual({ ok: true, bookName: '054-05_1_' })
  })

  it('rejects non-.xml extensions', () => {
    expect(validateXmlFilename('readme.txt')).toEqual({ ok: false, reason: 'not-xml-extension' })
    expect(validateXmlFilename('books.json')).toEqual({ ok: false, reason: 'not-xml-extension' })
    expect(validateXmlFilename('017-01.XML')).toEqual({ ok: false, reason: 'not-xml-extension' })
    expect(validateXmlFilename('017-01')).toEqual({ ok: false, reason: 'not-xml-extension' })
  })

  it('rejects path traversal, separators, hidden files, and control chars', () => {
    for (const bad of [
      '',
      ' 017-01.xml',
      '017-01.xml ',
      '../017-01.xml',
      'sub/017-01.xml',
      'sub\\017-01.xml',
      '..xml',
      'a..b.xml',
      '.hidden.xml',
      '.xml',
      '017-01\x00.xml',
      '017-01\n.xml',
    ]) {
      expect(validateXmlFilename(bad)).toEqual({ ok: false, reason: 'unsafe-filename' })
    }
  })
})

describe('selectBooksForDownload & bulkDownloadZipName', () => {
  it('filters invalid paths, sorts naturally, and returns archive names', () => {
    const result = selectBooksForDownload(
      [
        'docs/017-10.xml',
        'docs/017-02.xml',
        'docs/017-01.xml',
        'docs/017-02.xml', // duplicate
        'docs/notes.txt',
        'docs/../secret.xml',
        '/abs/017-01.xml',
        'docs/.hidden.xml',
        'other/017-03.xml',
      ],
      { dir: 'docs/' },
    )

    expect(result.targets).toEqual([
      { path: 'docs/017-01.xml', archiveName: '017-01.xml', bookName: '017-01' },
      { path: 'docs/017-02.xml', archiveName: '017-02.xml', bookName: '017-02' },
      { path: 'docs/017-10.xml', archiveName: '017-10.xml', bookName: '017-10' },
    ])
    expect(result.rejected).toEqual([
      { path: 'docs/notes.txt', reason: 'not-xml-extension' },
      { path: 'docs/../secret.xml', reason: 'unsafe-path' },
      { path: '/abs/017-01.xml', reason: 'unsafe-path' },
      { path: 'docs/.hidden.xml', reason: 'unsafe-path' },
      { path: 'other/017-03.xml', reason: 'outside-dir' },
    ])
    expect(result.missing).toEqual([])
  })

  it('restricts to selected paths and reports missing ones', () => {
    const result = selectBooksForDownload(
      ['docs/017-01.xml', 'docs/017-02.xml', 'docs/017-10.xml'],
      { selected: ['docs/017-10.xml', 'docs/999-01.xml', 'docs/017-01.xml'] },
    )
    expect(result.targets.map((t) => t.path)).toEqual(['docs/017-01.xml', 'docs/017-10.xml'])
    expect(result.missing).toEqual(['docs/999-01.xml'])
  })

  it('disambiguates colliding basenames across directories', () => {
    const result = selectBooksForDownload(['a/001.xml', 'b/001.xml', 'a/002.xml'])
    expect(result.targets).toEqual([
      { path: 'a/001.xml', archiveName: 'a/001.xml', bookName: '001' },
      { path: 'a/002.xml', archiveName: '002.xml', bookName: '002' },
      { path: 'b/001.xml', archiveName: 'b/001.xml', bookName: '001' },
    ])
  })

  it('formats and sanitizes ZIP archive names', () => {
    const date = new Date(2026, 11, 29, 14, 7, 17) // local time
    expect(bulkDownloadZipName('toyo_urenja_tei', date)).toBe('toyo_urenja_tei-xml-20261229_140717.zip')
    expect(bulkDownloadZipName('../weird repo/', date)).toBe('weird-repo-xml-20261229_140717.zip')
  })
})

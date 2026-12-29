import {
  buildBulkUploadFiles,
  bulkDownloadZipName,
  estimateLineDiff,
  findAdjacentBooks,
  planBulkUpload,
  selectBooksForDownload,
  sortBookPaths,
  validateXmlFilename,
} from '@/lib/bulk-xml'

const TEI_A = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader><fileDesc><titleStmt><title>Book A</title></titleStmt></fileDesc></teiHeader>
  <text><body><p>Line 1</p></body></text>
</TEI>`

const TEI_A_EDITED = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader><fileDesc><titleStmt><title>Book A (revised)</title></titleStmt></fileDesc></teiHeader>
  <text><body><p>Line 1</p><p>Line 2</p></body></text>
</TEI>`

const TEI_B = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader><fileDesc><titleStmt><title>Book B</title></titleStmt></fileDesc></teiHeader>
  <text><body><p>Hello</p></body></text>
</TEI>`

const NON_TEI_XML = `<?xml version="1.0" encoding="UTF-8"?><root><item>ok</item></root>`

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

describe('estimateLineDiff', () => {
  it('estimates modified, added, and removed lines', () => {
    expect(estimateLineDiff('a\nb\nc', 'a\nB\nc')).toEqual({
      existingLines: 3,
      incomingLines: 3,
      lineDelta: 0,
      changedLines: 1,
    })
    expect(estimateLineDiff('a\nb', 'a\nb\nc\nd')).toEqual({
      existingLines: 2,
      incomingLines: 4,
      lineDelta: 2,
      changedLines: 2,
    })
    expect(estimateLineDiff('a\nb\nc\nd', 'a\nd')).toEqual({
      existingLines: 4,
      incomingLines: 2,
      lineDelta: -2,
      changedLines: 2,
    })
  })

  it('reports at least 1 changed line when only line endings differ', () => {
    const diff = estimateLineDiff('a\nb', 'a\r\nb')
    expect(diff.lineDelta).toBe(0)
    expect(diff.changedLines).toBe(1)
  })
})

describe('planBulkUpload', () => {
  const parser = new DOMParser()

  it('classifies create, overwrite, unchanged, and invalid in a mixed batch', () => {
    const existing = new Map<string, string>([
      ['docs/017-01.xml', TEI_A],
      ['docs/017-02.xml', TEI_B],
    ])
    const incoming = [
      { filename: '017-01.xml', content: TEI_A_EDITED }, // overwrite
      { filename: '017-02.xml', content: TEI_B }, // unchanged
      { filename: '017-03.xml', content: TEI_B }, // create
      { filename: 'notes.txt', content: 'hello' }, // non-xml
      { filename: '../evil.xml', content: TEI_A }, // path traversal
      { filename: '017-04.xml', content: '<TEI><broken>' }, // invalid xml
      { filename: '017-05.xml', content: '   ' }, // empty
    ]

    const plan = planBulkUpload(incoming, existing, 'docs/', { parser })

    expect(plan.requiresOverwriteConfirm).toBe(true)
    expect(plan.writableCount).toBe(2)

    expect(plan.creates).toEqual([
      { filename: '017-03.xml', path: 'docs/017-03.xml', action: 'create' },
    ])
    expect(plan.unchanged).toEqual([
      { filename: '017-02.xml', path: 'docs/017-02.xml', action: 'unchanged' },
    ])
    expect(plan.overwrites).toHaveLength(1)
    expect(plan.overwrites[0]).toMatchObject({
      filename: '017-01.xml',
      path: 'docs/017-01.xml',
      action: 'overwrite',
      diff: {
        existingLines: 5,
        incomingLines: 5,
        lineDelta: 0,
        changedLines: 2,
      },
    })
    expect(plan.invalid.map((i) => ({ filename: i.filename, path: i.path, reason: i.reason }))).toEqual([
      { filename: 'notes.txt', path: null, reason: 'not-xml-extension' },
      { filename: '../evil.xml', path: null, reason: 'unsafe-filename' },
      { filename: '017-04.xml', path: 'docs/017-04.xml', reason: 'invalid-xml' },
      { filename: '017-05.xml', path: 'docs/017-05.xml', reason: 'empty-content' },
    ])
  })

  it('sets requiresOverwriteConfirm to false when there are no overwrites', () => {
    const existing = new Map<string, string>([['017-01.xml', TEI_A]])
    const plan = planBulkUpload(
      [
        { filename: '017-01.xml', content: TEI_A },
        { filename: '017-02.xml', content: TEI_B },
      ],
      existing,
      '',
      { parser },
    )
    expect(plan.requiresOverwriteConfirm).toBe(false)
    expect(plan.writableCount).toBe(1)
    expect(plan.unchanged).toHaveLength(1)
    expect(plan.creates[0].path).toBe('017-02.xml')
  })

  it('rejects duplicate filenames within the same upload batch', () => {
    const plan = planBulkUpload(
      [
        { filename: '017-01.xml', content: TEI_A },
        { filename: '017-01.xml', content: TEI_B },
      ],
      new Map(),
      'docs',
      { parser },
    )
    expect(plan.creates).toHaveLength(1)
    expect(plan.invalid).toHaveLength(1)
    expect(plan.invalid[0].reason).toBe('duplicate-filename')
  })

  it('supports requireTei option to reject well-formed non-TEI XML', () => {
    const permissive = planBulkUpload(
      [{ filename: 'other.xml', content: NON_TEI_XML }],
      new Map(),
      'docs',
      { parser },
    )
    expect(permissive.creates).toHaveLength(1)

    const strict = planBulkUpload(
      [
        { filename: 'other.xml', content: NON_TEI_XML },
        { filename: '017-01.xml', content: TEI_A },
      ],
      new Map(),
      'docs',
      { parser, requireTei: true },
    )
    expect(strict.creates.map((c) => c.filename)).toEqual(['017-01.xml'])
    expect(strict.invalid).toHaveLength(1)
    expect(strict.invalid[0].reason).toBe('not-tei')
  })

  it('rejects all items when targetDir itself contains path traversal', () => {
    const plan = planBulkUpload(
      [{ filename: '017-01.xml', content: TEI_A }],
      new Map(),
      '../outside',
      { parser },
    )
    expect(plan.writableCount).toBe(0)
    expect(plan.invalid).toHaveLength(1)
    expect(plan.invalid[0]).toMatchObject({
      filename: '017-01.xml',
      path: null,
      reason: 'unsafe-filename',
    })
  })
})

describe('buildBulkUploadFiles', () => {
  const parser = new DOMParser()

  it('excludes overwrites unless allowOverwrite is true', () => {
    const existing = new Map<string, string>([
      ['docs/017-01.xml', TEI_A],
      ['docs/017-02.xml', TEI_B],
    ])
    const incoming = [
      { filename: '017-01.xml', content: TEI_A_EDITED },
      { filename: '017-02.xml', content: TEI_B },
      { filename: '017-03.xml', content: TEI_B },
    ]
    const plan = planBulkUpload(incoming, existing, 'docs', { parser })

    expect(buildBulkUploadFiles(plan, incoming, { allowOverwrite: false })).toEqual([
      { path: 'docs/017-03.xml', content: TEI_B },
    ])
    expect(buildBulkUploadFiles(plan, incoming, { allowOverwrite: true })).toEqual([
      { path: 'docs/017-01.xml', content: TEI_A_EDITED },
      { path: 'docs/017-03.xml', content: TEI_B },
    ])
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
    const date = new Date(2026, 11, 29) // 2026-12-29 local
    expect(bulkDownloadZipName('toyo_urenja_tei', date)).toBe('toyo_urenja_tei-xml-20261229.zip')
    expect(bulkDownloadZipName('../weird repo/', date)).toBe('weird-repo-xml-20261229.zip')
  })
})

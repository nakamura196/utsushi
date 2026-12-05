// The book list as CSV (docs/plans/workflow-status.md, (e)).

import { CSV_BOM, csvField, csvFileName, geneticPagesCsv, isoUtc, ocrBooksCsv, ocrBooksCsvHeader, toCsv } from '@/lib/books-csv'

describe('csvField', () => {
  it('leaves plain text alone', () => {
    expect(csvField('001-01')).toBe('001-01')
    expect(csvField(111)).toBe('111')
    expect(csvField(null)).toBe('')
    expect(csvField(undefined)).toBe('')
  })
  it('quotes a field with a comma, a quote or a line break, and doubles the quotes', () => {
    expect(csvField('a,b')).toBe('"a,b"')
    expect(csvField('say "hi"')).toBe('"say ""hi"""')
    expect(csvField('a\nb')).toBe('"a\nb"')
    expect(csvField('a\r\nb')).toBe('"a\r\nb"')
  })
  it('keeps Japanese as it is', () => {
    expect(csvField('大般若波羅蜜多經')).toBe('大般若波羅蜜多經')
  })
  it('stops a spreadsheet from running a title that looks like a formula', () => {
    expect(csvField('=1+1')).toBe("'=1+1")
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvField('-cmd')).toBe("'-cmd")
    expect(csvField('-12')).toBe('-12')
  })
})

describe('toCsv', () => {
  it('has the BOM, CRLF after every row (also the last)', () => {
    const text = toCsv([['a', 'b'], ['1', '2']])
    expect(text.startsWith(CSV_BOM)).toBe(true)
    expect(text.slice(1)).toBe('a,b\r\n1,2\r\n')
  })
  it('encodes to UTF-8 with the three BOM bytes first', () => {
    const bytes = new TextEncoder().encode(toCsv([['大']]))
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  })
})

describe('isoUtc / csvFileName', () => {
  it('writes a time in UTC without milliseconds, from any offset', () => {
    expect(isoUtc('2026-12-20T02:10:00Z')).toBe('2026-12-20T02:10:00Z')
    expect(isoUtc('2026-12-20T11:10:00+09:00')).toBe('2026-12-20T02:10:00Z')
    expect(isoUtc(undefined)).toBe('')
    expect(isoUtc('not a time')).toBe('not a time')
  })
  it('names the file <repo>-books-YYYYMMDD.csv', () => {
    expect(csvFileName('books-tei', new Date(2026, 11, 5, 23, 59))).toBe('books-tei-books-20261205.csv')
  })
})

const label = (id: string | null | undefined) => ({ todo: '準備済', done: '作業完了' })[id ?? ''] ?? ''

describe('ocrBooksCsv', () => {
  const rows = [
    ['001-01', { file: 'docs/001-01.xml', title: '大般若波羅蜜多經, 1', pages: 111, status: 'done', statusBy: 'aitani', statusAt: '2026-12-03T05:12:34Z' }],
    ['001-02', { file: 'docs/001-02.xml', title: 'B "quoted"', pages: 0 }],
    ['001-03', { file: 'docs/001-03.xml', title: 'C', pages: 3, status: 'proofread' }],
  ] as const
  const text = ocrBooksCsv(rows, { statusLabel: label, editorUrl: (file) => `https://tei-editor.ldas.jp/ja/editor?gh_path=${file}` })
  const lines = text.slice(1).split('\r\n')

  it('has the header, then one row per book in the order given', () => {
    expect(lines[0]).toBe('id,file,title,pages,status,status_label,status_changed_by,status_changed_at,editor_url')
    expect(lines).toHaveLength(5) // header + 3 + the empty piece after the last CRLF
    expect(lines[4]).toBe('')
  })
  it('fills a book with a status, quoting the title that has a comma', () => {
    expect(lines[1]).toBe(
      '001-01,docs/001-01.xml,"大般若波羅蜜多經, 1",111,done,作業完了,aitani,2026-12-03T05:12:34Z,https://tei-editor.ldas.jp/ja/editor?gh_path=docs/001-01.xml',
    )
  })
  it('leaves status columns empty for a book with no status, and doubles quotes', () => {
    expect(lines[2]).toBe('001-02,docs/001-02.xml,"B ""quoted""",0,,,,,https://tei-editor.ldas.jp/ja/editor?gh_path=docs/001-02.xml')
  })
  it('keeps a status id that is not in the list, with no label', () => {
    expect(lines[3]).toBe('001-03,docs/001-03.xml,C,3,proofread,,,,https://tei-editor.ldas.jp/ja/editor?gh_path=docs/001-03.xml')
  })
})

describe('ocrBooksCsv with the credit columns', () => {
  const ids = ['todo', 'in-progress', 'done', 'checked']
  const rows = [
    [
      '001-01',
      {
        file: 'docs/001-01.xml',
        title: 'A',
        pages: 2,
        status: 'checked',
        statusBy: 'lead',
        statusAt: '2026-12-20T11:10:00+09:00',
        stages: { 'in-progress': { by: 'corrector', at: '2026-12-10T01:02:03Z' }, done: { by: 'corrector', at: '2026-12-18T07:31:12Z' }, checked: { by: 'lead', at: '2026-12-20T02:10:00Z' } },
      },
    ],
    ['001-02', { file: 'docs/001-02.xml', title: 'B', pages: 1, status: 'done', stages: { done: { at: '2026-12-01T00:00:00Z' } } }],
    ['001-03', { file: 'docs/001-03.xml', title: 'C', pages: 1 }],
  ] as const
  const text = ocrBooksCsv(rows, { statusLabel: label, editorUrl: (f) => `u/${f}`, statusIds: ids })
  const lines = text.slice(1).split('\r\n')

  it('has <id>_by and <id>_at for each status of the list, ids not labels, before the editor link', () => {
    expect(ocrBooksCsvHeader(ids)).toEqual([
      'id', 'file', 'title', 'pages', 'status', 'status_label', 'status_changed_by', 'status_changed_at',
      'todo_by', 'todo_at', 'in-progress_by', 'in-progress_at', 'done_by', 'done_at', 'checked_by', 'checked_at', 'editor_url',
    ])
    expect(lines[0]).toBe(ocrBooksCsvHeader(ids).join(','))
  })
  it('fills who and when per status from stages (UTC), and leaves the others empty', () => {
    expect(lines[1]).toBe('001-01,docs/001-01.xml,A,2,checked,,lead,2026-12-20T02:10:00Z,,,corrector,2026-12-10T01:02:03Z,corrector,2026-12-18T07:31:12Z,lead,2026-12-20T02:10:00Z,u/docs/001-01.xml')
    expect(lines[2]).toBe('001-02,docs/001-02.xml,B,1,done,作業完了,,,,,,,,2026-12-01T00:00:00Z,,,u/docs/001-02.xml')
    expect(lines[3]).toBe('001-03,docs/001-03.xml,C,1,,,,,,,,,,,,,u/docs/001-03.xml')
  })
  it('every row has as many fields as the header', () => {
    for (const l of lines.slice(1, 4)) expect(l.split(',')).toHaveLength(17)
  })
})

describe('geneticPagesCsv', () => {
  it('writes one row per page', () => {
    const text = geneticPagesCsv(
      [
        { book: 'ms-1', path: 'ms-1/f-1r.xml', status: 'done', by: 'a', at: '2026-12-03T14:12:34+09:00' },
        { book: 'ms-1', path: 'ms-1/f-1v.xml', status: null },
      ],
      { statusLabel: label, editorUrl: (p) => `u/${p}` },
    )
    expect(text.slice(1).split('\r\n')).toEqual([
      'book,page_file,status,status_label,status_changed_by,status_changed_at,editor_url',
      'ms-1,ms-1/f-1r.xml,done,作業完了,a,2026-12-03T05:12:34Z,u/ms-1/f-1r.xml',
      'ms-1,ms-1/f-1v.xml,,,,,u/ms-1/f-1v.xml',
      '',
    ])
  })
})

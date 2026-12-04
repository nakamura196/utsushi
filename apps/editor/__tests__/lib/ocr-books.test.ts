// One TEI file = one book (docs/plans/ocr-books.md, Stage 1): the index the book list reads,
// and what the index script takes from each book file.

import {
  bookNameOf,
  BooksIndexError,
  compareBookNames,
  countBookStatuses,
  OCR_BOOK_STATUSES,
  parseBooksIndex,
  serializeBooksIndex,
  summarizeBookTei,
  type BooksIndex,
} from '@/lib/ocr-books'
import { GE_PAGE_STATUSES } from '@/lib/ge-profile'

// Shaped like toyo-bunko/toyo_urenja_tei docs/001-01.xml, cut down to two pages.
const bookTei = (revisionDesc = '<revisionDesc>', body = '<pb n="1"/>壹函之一<pb n="2"/>大般若') => `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>大般若波羅蜜多經
          1, 2</title>
        <respStmt><resp>Automated Transcription</resp><name>NDL古典籍OCR-Lite</name></respStmt>
      </titleStmt>
      <publicationStmt>
        <idno type="URI">https://u-renja.toyobunko-lab.jp/api/iiif/2/001-01/manifest</idno>
      </publicationStmt>
      <sourceDesc><msDesc><msIdentifier><idno type="函册次">001-01</idno></msIdentifier></msDesc></sourceDesc>
    </fileDesc>
    ${revisionDesc}
      <listChange><change notBefore="2025-07-26" notAfter="2026-01-17">画像と照らして校正した。</change></listChange>
    </revisionDesc>
  </teiHeader>
  <text><body><p>${body}</p></body></text>
  <facsimile sameAs="https://example.org/other/manifest">
    <surface n="1"/><surface n="2"/>
  </facsimile>
</TEI>`

const parser = new DOMParser()

describe('summarizeBookTei', () => {
  it('reads title, manifest and page count; no @status means not set', () => {
    expect(summarizeBookTei(bookTei(), parser)).toEqual({
      title: '大般若波羅蜜多經 1, 2',
      manifest: 'https://u-renja.toyobunko-lab.jp/api/iiif/2/001-01/manifest',
      pages: 2,
    })
  })

  it('a note like "画像と照らして校正した。" does not count as a status (12-01 decision)', () => {
    expect(summarizeBookTei(bookTei(), parser).status).toBeUndefined()
  })

  it('reads revisionDesc/@status', () => {
    expect(summarizeBookTei(bookTei('<revisionDesc status="done">'), parser).status).toBe('done')
    expect(summarizeBookTei(bookTei('<revisionDesc status="in-progress">'), parser).status).toBe('in-progress')
  })

  it('an unknown @status is reported, not indexed', () => {
    const s = summarizeBookTei(bookTei('<revisionDesc status="proofread">'), parser)
    expect(s.status).toBeUndefined()
    expect(s.unknownStatus).toBe('proofread')
  })

  it('counts page breaks when there are no surfaces, and 0 for an empty body (not yet OCRed)', () => {
    const noSurfaces = bookTei().replace(/<facsimile[\s\S]*<\/facsimile>/, '')
    expect(summarizeBookTei(noSurfaces, parser).pages).toBe(2)
    const empty = bookTei('<revisionDesc>', '').replace(/<facsimile[\s\S]*<\/facsimile>/, '<facsimile sameAs="https://x/m"/>')
    expect(summarizeBookTei(empty, parser).pages).toBe(0)
  })

  it('falls back to facsimile/@sameAs when there is no URI idno', () => {
    const xml = bookTei().replace(/<idno type="URI">[^<]*<\/idno>/, '')
    expect(summarizeBookTei(xml, parser).manifest).toBe('https://example.org/other/manifest')
  })

  it('rejects broken XML and non-TEI documents', () => {
    expect(() => summarizeBookTei('<TEI', parser)).toThrow(BooksIndexError)
    expect(() => summarizeBookTei('<TEI/>', parser)).toThrow(BooksIndexError)
  })
})

describe('the index file', () => {
  const index: BooksIndex = {
    version: 1,
    books: {
      '001-10': { file: 'docs/001-10.xml', title: 'B', pages: 3, status: 'done', updated: '2026-12-01T00:00:00Z' },
      '001-02': { file: 'docs/001-02.xml', title: 'A', manifest: 'https://x/m', pages: 111 },
      '248-07(1)': { file: 'docs/248-07(1).xml', title: '248-07(1)', pages: 47 },
    },
  }

  it('round-trips', () => {
    expect(parseBooksIndex(serializeBooksIndex(index))).toEqual(index)
  })

  it('writes one book per line in shelf-number order, so a status change is a one-line diff', () => {
    const lines = serializeBooksIndex(index).split('\n')
    expect(lines.filter((l) => l.startsWith('    "')).map((l) => l.trim().split('"')[1])).toEqual(['001-02', '001-10', '248-07(1)'])
    expect(lines[0]).toBe('{')
    expect(lines.at(-1)).toBe('')
  })

  it('an empty index is valid', () => {
    expect(parseBooksIndex(serializeBooksIndex({ version: 1, books: {} }))).toEqual({ version: 1, books: {} })
  })

  it.each([
    ['not JSON', '{'],
    ['another version', '{"version":2,"books":{}}'],
    ['books not an object', '{"version":1,"books":[]}'],
    ['an entry without file', '{"version":1,"books":{"a":{"title":"t","pages":1}}}'],
    ['a negative page count', '{"version":1,"books":{"a":{"file":"a.xml","title":"t","pages":-1}}}'],
    ['an unknown status', '{"version":1,"books":{"a":{"file":"a.xml","title":"t","pages":1,"status":"ok"}}}'],
  ])('rejects %s', (_label, text) => {
    expect(() => parseBooksIndex(text)).toThrow(BooksIndexError)
  })
})

it('book names: the file name without .xml, unusual names included', () => {
  expect(bookNameOf('001-01.xml')).toBe('001-01')
  expect(bookNameOf('054-05_1_.xml')).toBe('054-05_1_')
  expect(bookNameOf('248-07(1).xml')).toBe('248-07(1)')
  expect(bookNameOf('332.xml')).toBe('332')
  expect(bookNameOf('README.md')).toBeNull()
})

it('shelf numbers sort naturally', () => {
  expect(['001-10', '332', '001-02', '054-05_2_', '054-05', '054-05_1_'].sort(compareBookNames)).toEqual([
    '001-02',
    '001-10',
    '054-05',
    '054-05_1_',
    '054-05_2_',
    '332',
  ])
})

it('counts books per status, with "not set" separate from "not started"', () => {
  expect(
    countBookStatuses([
      { file: 'a', title: '', pages: 1 },
      { file: 'b', title: '', pages: 1, status: 'todo' },
      { file: 'c', title: '', pages: 1, status: 'done' },
    ]),
  ).toEqual({ unset: 1, todo: 1, 'in-progress': 0, done: 1, total: 3 })
})

it('uses the same status values as the genetic pages', () => {
  expect([...OCR_BOOK_STATUSES]).toEqual([...GE_PAGE_STATUSES])
})

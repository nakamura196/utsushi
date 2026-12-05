// One TEI file = one book (docs/plans/ocr-books.md, Stage 1): the index the book list reads,
// and what the index script takes from each book file.

import {
  bookIndexEntry,
  bookNameOf,
  bookOfPath,
  headerBookStatus,
  setRevisionDescStatus,
  withHeaderBookStatus,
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
import { generateTEIXML, parseTEIXML } from '@/lib/tei-parser'

// Shaped like a real one-book-per-file TEI (docs/001-01.xml), cut down to two pages.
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

// ---- Stage 2: setting the book status ----

describe('setRevisionDescStatus', () => {
  /** Lines that differ between two texts of the same line count. */
  const changedLines = (a: string, b: string) => {
    const x = a.split('\n')
    const y = b.split('\n')
    expect(y.length).toBe(x.length)
    return x.flatMap((line, i) => (line === y[i] ? [] : [[line, y[i]]]))
  }

  it('adds the attribute to the start tag and changes nothing else', () => {
    const xml = bookTei()
    const out = setRevisionDescStatus(xml, 'done', parser)
    expect(changedLines(xml, out)).toEqual([['    <revisionDesc>', '    <revisionDesc status="done">']])
    expect(summarizeBookTei(out, parser).status).toBe('done')
  })

  it('replaces an existing status in place and keeps other attributes', () => {
    const xml = bookTei(`<revisionDesc xml:lang="ja" status='todo' n="1">`)
    const out = setRevisionDescStatus(xml, 'in-progress', parser)
    expect(changedLines(xml, out)).toEqual([[`    <revisionDesc xml:lang="ja" status='todo' n="1">`, `    <revisionDesc xml:lang="ja" status="in-progress" n="1">`]])
  })

  it('null removes the status; setting the same value is no change', () => {
    const xml = bookTei('<revisionDesc status="done">')
    expect(setRevisionDescStatus(xml, null, parser)).toBe(bookTei())
    expect(setRevisionDescStatus(xml, 'done', parser)).toBe(xml)
    expect(setRevisionDescStatus(bookTei(), null, parser)).toBe(bookTei())
  })

  it('works on an empty revisionDesc', () => {
    const xml = bookTei().replace(/<revisionDesc>[\s\S]*<\/revisionDesc>/, '<revisionDesc/>')
    expect(setRevisionDescStatus(xml, 'todo', parser)).toContain('<revisionDesc status="todo"/>')
  })

  it('refuses rather than guess', () => {
    const noRev = bookTei().replace(/<revisionDesc>[\s\S]*<\/revisionDesc>/, '')
    expect(() => setRevisionDescStatus(noRev, 'done', parser)).toThrow(/no <revisionDesc>/)
    // A second start tag, even one inside a comment, makes the target unclear.
    const commented = bookTei().replace('<teiHeader>', '<teiHeader><!-- <revisionDesc status="x"> -->')
    expect(() => setRevisionDescStatus(commented, 'done', parser)).toThrow(/more than one/)
    expect(() => setRevisionDescStatus('', 'done', parser)).toThrow(BooksIndexError)
    expect(() => setRevisionDescStatus(bookTei().replace('</TEI>', ''), 'done', parser)).toThrow(/not well-formed/)
  })
})

it('bookOfPath: only files directly in the book folder are books', () => {
  expect(bookOfPath('docs', 'docs/001-01.xml')).toBe('001-01')
  expect(bookOfPath('docs', 'docs/proofread/020-01.xml')).toBeNull()
  expect(bookOfPath('docs', 'other/001-01.xml')).toBeNull()
  expect(bookOfPath('', '332.xml')).toBe('332')
  expect(bookOfPath('', 'docs/332.xml')).toBeNull()
})

it('bookIndexEntry: the entry the index script would write, from the edited file', () => {
  expect(bookIndexEntry('docs/001-01.xml', setRevisionDescStatus(bookTei(), 'done', parser), parser)).toEqual({
    file: 'docs/001-01.xml',
    title: '大般若波羅蜜多經 1, 2',
    manifest: 'https://u-renja.toyobunko-lab.jp/api/iiif/2/001-01/manifest',
    pages: 2,
    status: 'done',
  })
})

describe('the status in the OCR editor header (xml2js)', () => {
  it('reads it, and a text save writes the committed status back', async () => {
    const doc = await parseTEIXML(bookTei('<revisionDesc status="todo">'))
    expect(headerBookStatus(doc.originalHeader)).toBe('todo')
    const saved = generateTEIXML({ ...doc, originalHeader: withHeaderBookStatus(doc.originalHeader, 'done') })
    expect(summarizeBookTei(saved, parser).status).toBe('done')
    // The change is still there, and the header object of the open document is not modified.
    expect(saved).toContain('画像と照らして校正した。')
    expect(headerBookStatus(doc.originalHeader)).toBe('todo')
    const cleared = generateTEIXML({ ...doc, originalHeader: withHeaderBookStatus(doc.originalHeader, null) })
    expect(summarizeBookTei(cleared, parser).status).toBeUndefined()
  })

  it('handles an empty revisionDesc and a header without one', async () => {
    const empty = await parseTEIXML(bookTei().replace(/<revisionDesc>[\s\S]*<\/revisionDesc>/, '<revisionDesc/>'))
    expect(headerBookStatus(empty.originalHeader)).toBeNull()
    const saved = generateTEIXML({ ...empty, originalHeader: withHeaderBookStatus(empty.originalHeader, 'in-progress') })
    expect(summarizeBookTei(saved, parser).status).toBe('in-progress')
    const none = await parseTEIXML(bookTei().replace(/<revisionDesc>[\s\S]*<\/revisionDesc>/, ''))
    expect(withHeaderBookStatus(none.originalHeader, null)).toBe(none.originalHeader)
    const added = generateTEIXML({ ...none, originalHeader: withHeaderBookStatus(none.originalHeader, 'done') })
    expect(summarizeBookTei(added, parser).status).toBe('done')
  })
})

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
  parseBooksIndex,
  serializeBooksIndex,
  summarizeBookTei,
  type BooksIndex,
} from '@/lib/ocr-books'
import { DEFAULT_STATUS_IDS, type WorkflowStatus } from '@/lib/workflow-statuses'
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

  it('an @status that is not in any list is kept as written (the screens mark it as unknown)', () => {
    const s = summarizeBookTei(bookTei('<revisionDesc status="proofread">'), parser)
    expect(s.status).toBe('proofread')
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
    version: 2,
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

  it('accepts any status id, also one that is not in the list, and keeps it', () => {
    const text = '{"version":1,"books":{"a":{"file":"a.xml","title":"t","pages":1,"status":"proofread"}}}'
    const parsed = parseBooksIndex(text)
    expect(parsed.books.a.status).toBe('proofread')
    expect(parseBooksIndex(serializeBooksIndex(parsed))).toEqual(parsed)
  })

  it('reads version 1 (no stages) and writes version 2', () => {
    const v1 = '{"version":1,"books":{"a":{"file":"a.xml","title":"t","pages":1,"status":"done","statusBy":"u","statusAt":"2026-12-01T00:00:00Z"}}}'
    const parsed = parseBooksIndex(v1)
    expect(parsed.version).toBe(2)
    expect(parsed.books.a.stages).toBeUndefined()
    expect(serializeBooksIndex(parsed)).toContain('"version": 2')
  })

  it('keeps stages through a round trip, one book per line', () => {
    const withStages: BooksIndex = {
      version: 2,
      books: {
        a: {
          file: 'a.xml',
          title: 't',
          pages: 1,
          status: 'checked',
          statusBy: 'lead',
          statusAt: '2026-12-20T02:10:00Z',
          stages: { done: { by: 'corrector', at: '2026-12-18T07:31:12Z' }, checked: { by: 'lead', at: '2026-12-20T02:10:00Z' }, 'in-progress': { at: '2026-12-10T01:02:03Z' } },
        },
      },
    }
    const text = serializeBooksIndex(withStages)
    expect(text.split('\n').filter((l) => l.startsWith('    "a"'))).toHaveLength(1)
    expect(parseBooksIndex(text)).toEqual(withStages)
  })

  it.each([
    ['stages that is not an object', '{"version":2,"books":{"a":{"file":"a.xml","title":"t","pages":1,"stages":[]}}}'],
    ['a stage without "at"', '{"version":2,"books":{"a":{"file":"a.xml","title":"t","pages":1,"stages":{"done":{"by":"u"}}}}}'],
    ['a stage whose by is not a string', '{"version":2,"books":{"a":{"file":"a.xml","title":"t","pages":1,"stages":{"done":{"by":3,"at":"x"}}}}}'],
  ])('rejects %s', (_name, text) => {
    expect(() => parseBooksIndex(text)).toThrow(BooksIndexError)
  })

  it('an empty index is valid', () => {
    expect(parseBooksIndex(serializeBooksIndex({ version: 2, books: {} }))).toEqual({ version: 2, books: {} })
  })

  it.each([
    ['not JSON', '{'],
    ['another version', '{"version":3,"books":{}}'],
    ['books not an object', '{"version":1,"books":[]}'],
    ['an entry without file', '{"version":1,"books":{"a":{"title":"t","pages":1}}}'],
    ['a negative page count', '{"version":1,"books":{"a":{"file":"a.xml","title":"t","pages":-1}}}'],
    ['a status that is not a string', '{"version":1,"books":{"a":{"file":"a.xml","title":"t","pages":1,"status":3}}}'],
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
  const c = countBookStatuses([
    { file: 'a', title: '', pages: 1 },
    { file: 'b', title: '', pages: 1, status: 'todo' },
    { file: 'c', title: '', pages: 1, status: 'done' },
  ])
  expect(c).toEqual({ byId: { todo: 1, 'in-progress': 0, done: 1 }, unset: 1, unknown: 0, total: 3 })
})

describe('counting with a status list of the repository\'s own', () => {
  const list: WorkflowStatus[] = [
    { id: 'todo', label: 'Ready' },
    { id: 'in-progress', label: 'In progress' },
    { id: 'done', label: 'Done', credit: true },
    { id: 'checked', label: 'Checked' },
  ]
  const entry = (status?: string) => ({ file: 'f', title: '', pages: 1, ...(status ? { status } : {}) })

  it('counts every id of the list, in its own bucket', () => {
    const c = countBookStatuses([entry('todo'), entry('checked'), entry('checked'), entry('done')], list)
    expect(c.byId).toEqual({ todo: 1, 'in-progress': 0, done: 1, checked: 2 })
    expect(c.unset + c.unknown).toBe(0)
    expect(c.total).toBe(4)
  })

  it('counts a value that is not in the list apart, and "not set" apart from it', () => {
    const c = countBookStatuses([entry(), entry('proofread'), entry('proofread'), entry('checked')], list)
    expect(c).toMatchObject({ unset: 1, unknown: 2, total: 4 })
    expect(c.byId.checked).toBe(1)
  })

  it('with the default list, a status of the repository\'s own (checked) is unknown', () => {
    expect(countBookStatuses([entry('checked')]).unknown).toBe(1)
  })
})

it('the default list is the three statuses the editor always had', () => {
  expect([...DEFAULT_STATUS_IDS]).toEqual(['todo', 'in-progress', 'done'])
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

  it('writes any configured id, and refuses one that is not a plain id', () => {
    expect(setRevisionDescStatus(bookTei(), 'checked', parser)).toContain('<revisionDesc status="checked">')
    for (const bad of ['Checked', '準備済', 'a b', '"x', '1st', '']) {
      expect(() => setRevisionDescStatus(bookTei(), bad, parser)).toThrow(BooksIndexError)
    }
  })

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

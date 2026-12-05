// The history of status changes (docs/plans/workflow-status.md, (b); first written by docs/plans/status-by.md): the records shared by the OCR book files
// (file-per-book) and the genetic page files.

import {
  githubPersonUri,
  latestPerStatus,
  mergeStatusChanges,
  newStatusChange,
  readStatusChange,
  readStatusChanges,
  setStatusChangeText,
  statusChangeXml,
  StatusChangeError,
} from '@/lib/status-change'
import {
  assertStatusEdit,
  bookIndexEntry,
  BooksIndexError,
  headerBookStatusChange,
  headerBookStatusChanges,
  setRevisionDescStatus,
  summarizeBookTei,
  withHeaderBookStatus,
} from '@/lib/ocr-books'
import { openGePage, parseGePage, serializeGePage, type GePage } from '@/lib/ge-profile'
import { summarizePageTei } from '@/lib/books'
import { generateTEIXML, parseTEIXML } from '@/lib/tei-parser'

const parser = new DOMParser()
const TEI_NS = 'http://www.tei-c.org/ns/1.0'
const NOW = new Date('2026-12-03T05:12:34.567Z')
const DONE = newStatusChange('done', 'editor1', NOW)
const WIP = newStatusChange('in-progress', 'editor2', new Date('2026-12-01T00:00:00Z'))
const CHECKED = newStatusChange('checked', 'lead', new Date('2026-12-05T00:00:00Z'))

// Shaped like a real one-book-per-file TEI (docs/001-01.xml) (revisionDesc > listChange > change).
const ocrBook = (revisionDesc: string) => `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt><title>大般若</title></titleStmt>
      <publicationStmt><idno type="URI">https://example.org/001-01/manifest</idno></publicationStmt>
      <sourceDesc><p/></sourceDesc>
    </fileDesc>
    ${revisionDesc}
  </teiHeader>
  <text><body><p><pb n="1"/>a</p></body></text>
</TEI>
`
const LIST = `<revisionDesc>
      <listChange>
        <change when="2025-07-03" who="#nakamura">IIIF マニフェストの画像を、NDL古典籍OCR-Lite で機械翻刻した。</change>
        <change notBefore="2025-07-26" notAfter="2026-01-17">画像と照らして校正した。</change>
      </listChange>
    </revisionDesc>`

const revOf = (xml: string) => parser.parseFromString(xml, 'application/xml').getElementsByTagNameNS(TEI_NS, 'revisionDesc')[0]

describe('the record', () => {
  it('is one element with whole seconds and a GitHub account URL', () => {
    expect(statusChangeXml(DONE)).toBe('<change type="status" status="done" when="2026-12-03T05:12:34Z" who="https://github.com/editor1"/>')
    expect(statusChangeXml(newStatusChange(null, 'editor1', NOW))).toBe('<change type="status" when="2026-12-03T05:12:34Z" who="https://github.com/editor1"/>')
  })

  it('refuses something that is not a GitHub login', () => {
    expect(() => githubPersonUri('a b')).toThrow(StatusChangeError)
    expect(() => newStatusChange('done', '"><x', NOW)).toThrow(StatusChangeError)
  })

  it('reads back a who that is not a GitHub account as written', () => {
    const xml = ocrBook('<revisionDesc><change type="status" status="todo" when="2026-01-01T00:00:00Z" who="#nakamura"/></revisionDesc>')
    expect(readStatusChange(revOf(xml))).toEqual({ status: 'todo', when: '2026-01-01T00:00:00Z', who: '#nakamura' })
  })
})

describe('setStatusChangeText (file-per-book: only revisionDesc changes)', () => {
  it('goes first in listChange, on its own line, and nothing else moves', () => {
    const before = ocrBook(LIST)
    const after = setStatusChangeText(before, DONE, parser)
    expect(after).toBe(
      before.replace(
        '<listChange>\n',
        `<listChange>\n        ${statusChangeXml(DONE)}\n`,
      ),
    )
    expect(readStatusChange(revOf(after))).toEqual({ status: 'done', when: '2026-12-03T05:12:34Z', by: 'editor1' })
  })

  it('adds a record in front of the earlier ones, which stay as they were', () => {
    const once = setStatusChangeText(ocrBook(LIST), WIP, parser)
    const twice = setStatusChangeText(once, DONE, parser)
    const thrice = setStatusChangeText(twice, CHECKED, parser)
    expect(thrice.match(/type="status"/g)).toHaveLength(3)
    // Each step adds exactly one line and nothing else.
    expect(twice).toBe(once.replace(`<listChange>\n        ${statusChangeXml(WIP)}`, `<listChange>\n        ${statusChangeXml(DONE)}\n        ${statusChangeXml(WIP)}`))
    expect(thrice.replace(`        ${statusChangeXml(CHECKED)}\n`, '')).toBe(twice)
    expect(readStatusChanges(revOf(thrice))).toEqual([CHECKED, DONE, WIP])
    expect(readStatusChange(revOf(thrice))).toEqual(CHECKED)
  })

  it('a cleared status is a record without @status, and goes in front like any other', () => {
    const cleared = newStatusChange(null, 'lead', new Date('2026-12-06T00:00:00Z'))
    const out = setStatusChangeText(setStatusChangeText(ocrBook(LIST), DONE, parser), cleared, parser)
    expect(readStatusChanges(revOf(out))).toEqual([cleared, DONE])
    expect(readStatusChange(revOf(out))?.status).toBeUndefined()
  })

  it('goes first in revisionDesc when there is no listChange, in front of the earlier records', () => {
    const direct = ocrBook(`<revisionDesc>\n      ${statusChangeXml(WIP)}\n      <change when="2025-07-03">x</change>\n    </revisionDesc>`)
    const out = setStatusChangeText(direct, DONE, parser)
    expect(out).toBe(direct.replace(`<revisionDesc>\n`, `<revisionDesc>\n      ${statusChangeXml(DONE)}\n`))
    expect(readStatusChanges(revOf(out))).toEqual([DONE, WIP])
  })

  it('works with change elements directly in revisionDesc, and with an empty revisionDesc', () => {
    const direct = ocrBook('<revisionDesc status="done">\n      <change when="2025-07-03">x</change>\n    </revisionDesc>')
    expect(setStatusChangeText(direct, DONE, parser)).toBe(
      direct.replace('<revisionDesc status="done">\n', `<revisionDesc status="done">\n      ${statusChangeXml(DONE)}\n`),
    )
    const empty = ocrBook('<revisionDesc status="done"/>')
    expect(setStatusChangeText(empty, DONE, parser)).toBe(
      ocrBook(`<revisionDesc status="done">\n      ${statusChangeXml(DONE)}\n    </revisionDesc>`),
    )
  })

  it('refuses files it cannot edit safely', () => {
    expect(() => setStatusChangeText(ocrBook(''), DONE, parser)).toThrow(/no <revisionDesc>/)
    expect(() => setStatusChangeText(ocrBook('<revisionDesc/><revisionDesc/>'), DONE, parser)).toThrow(/more than one/)
    expect(() => setStatusChangeText(ocrBook('<revisionDesc><listChange/></revisionDesc>'), DONE, parser)).toThrow(/empty/)
  })

  it('with the status itself: the index entry carries who and when', () => {
    const edited = setStatusChangeText(setRevisionDescStatus(ocrBook(LIST), 'done', parser), DONE, parser)
    expect(summarizeBookTei(edited, parser).statusChange).toEqual({ status: 'done', when: '2026-12-03T05:12:34Z', by: 'editor1' })
    expect(bookIndexEntry('docs/001-01.xml', edited, parser)).toMatchObject({
      status: 'done',
      statusBy: 'editor1',
      statusAt: '2026-12-03T05:12:34Z',
    })
  })
})

describe('the minimal-diff check of a book status change', () => {
  const before = ocrBook(LIST)
  const edited = (status: string | null, change: typeof DONE) => setStatusChangeText(setRevisionDescStatus(before, status, parser), change, parser)

  it('accepts the start tag edit plus the one added line', () => {
    expect(() => assertStatusEdit(before, edited('done', DONE), DONE)).not.toThrow()
    const withHistory = setStatusChangeText(before, WIP, parser)
    expect(() => assertStatusEdit(withHistory, edited2(withHistory), DONE)).not.toThrow()
    function edited2(x: string) {
      return setStatusChangeText(setRevisionDescStatus(x, 'done', parser), DONE, parser)
    }
  })

  it('accepts an empty revisionDesc that has to be opened for the record', () => {
    const empty = ocrBook('<revisionDesc/>')
    const out = setStatusChangeText(setRevisionDescStatus(empty, 'done', parser), DONE, parser)
    expect(() => assertStatusEdit(empty, out, DONE)).not.toThrow()
  })

  it('refuses a file that changed anywhere else', () => {
    const good = edited('done', DONE)
    expect(() => assertStatusEdit(before, good.replace('<p><pb', '<p> <pb'), DONE)).toThrow(BooksIndexError)
    expect(() => assertStatusEdit(before, good.replace('大般若', '大般若経'), DONE)).toThrow(BooksIndexError)
    // An earlier record rewritten, or removed, is not "one inserted line".
    const withHistory = setStatusChangeText(before, WIP, parser)
    const rewritten = setStatusChangeText(withHistory, DONE, parser).replace(statusChangeXml(WIP), statusChangeXml(CHECKED))
    expect(() => assertStatusEdit(withHistory, rewritten, DONE)).toThrow(BooksIndexError)
    const replaced = withHistory.replace(statusChangeXml(WIP), statusChangeXml(DONE))
    expect(() => assertStatusEdit(withHistory, replaced, DONE)).toThrow(BooksIndexError)
  })

  it('refuses a different or a second added line', () => {
    const good = edited('done', DONE)
    expect(() => assertStatusEdit(before, good, CHECKED)).toThrow(BooksIndexError)
    const twoLines = good.replace(statusChangeXml(DONE), `${statusChangeXml(DONE)}\n        ${statusChangeXml(CHECKED)}`)
    expect(() => assertStatusEdit(before, twoLines, DONE)).toThrow(BooksIndexError)
    expect(() => assertStatusEdit(before, before, DONE)).toThrow(BooksIndexError)
  })
})

describe('stages (the latest change that set each status)', () => {
  it('takes the first (newest) record that names a status, so a book sent back counts its latest', () => {
    const changes = [CHECKED, DONE, WIP, { ...DONE, by: 'old', when: '2026-11-01T00:00:00Z' }]
    expect(latestPerStatus(changes)).toEqual({
      checked: { by: 'lead', at: '2026-12-05T00:00:00Z' },
      done: { by: 'editor1', at: '2026-12-03T05:12:34Z' },
      'in-progress': { by: 'editor2', at: '2026-12-01T00:00:00Z' },
    })
  })
  it('skips cleared records, and keeps a who that is not a GitHub account', () => {
    expect(latestPerStatus([newStatusChange(null, 'x', NOW), { status: 'done', when: '2026-01-01T00:00:00Z', who: '#nakamura' }, { status: 'todo', when: '2026-01-01T00:00:00Z' }])).toEqual({
      done: { by: '#nakamura', at: '2026-01-01T00:00:00Z' },
      todo: { at: '2026-01-01T00:00:00Z' },
    })
  })
  it('is in the index entry, rebuilt from the file', () => {
    let xml = setRevisionDescStatus(ocrBook(LIST), 'in-progress', parser)
    xml = setStatusChangeText(xml, WIP, parser)
    xml = setStatusChangeText(setRevisionDescStatus(xml, 'done', parser), DONE, parser)
    xml = setStatusChangeText(setRevisionDescStatus(xml, 'in-progress', parser), CHECKED, parser)
    const entry = bookIndexEntry('docs/001-01.xml', xml, parser)
    expect(entry).toMatchObject({ status: 'in-progress', statusBy: 'lead', statusAt: '2026-12-05T00:00:00Z' })
    expect(entry.stages).toEqual({ checked: { by: 'lead', at: '2026-12-05T00:00:00Z' }, done: { by: 'editor1', at: '2026-12-03T05:12:34Z' }, 'in-progress': { by: 'editor2', at: '2026-12-01T00:00:00Z' } })
  })
  it('mergeStatusChanges puts fresh records in front and leaves out those already there', () => {
    expect(mergeStatusChanges([DONE, WIP], [WIP])).toEqual([DONE, WIP])
    expect(mergeStatusChanges([], [WIP])).toEqual([WIP])
  })
})

describe('the OCR editor header (xml2js): a later text save keeps the record', () => {
  it('writes the record into listChange and reads it back', async () => {
    const doc = await parseTEIXML(ocrBook(LIST))
    expect(headerBookStatusChange(doc.originalHeader)).toBeNull()
    const saved = generateTEIXML({ ...doc, originalHeader: withHeaderBookStatus(doc.originalHeader, 'done', DONE) })
    const s = summarizeBookTei(saved, parser)
    expect(s.status).toBe('done')
    expect(s.statusChange).toEqual({ status: 'done', when: '2026-12-03T05:12:34Z', by: 'editor1' })
    expect(saved).toContain('画像と照らして校正した。')
    expect(saved).toContain('IIIF マニフェストの画像を')
    // The record sits inside listChange (TEI: revisionDesc holds listChange or change, not both).
    const rev = revOf(saved)
    expect(Array.from(rev.children).map((c) => c.localName)).toEqual(['listChange'])

    // Reopened and saved again with a newer record: the history grows by one, the first record is kept.
    const reopened = await parseTEIXML(saved)
    expect(headerBookStatusChange(reopened.originalHeader)).toEqual(s.statusChange)
    const later = newStatusChange('in-progress', 'nakamura196', new Date('2026-12-04T00:00:00Z'))
    const again = generateTEIXML({ ...reopened, originalHeader: withHeaderBookStatus(reopened.originalHeader, 'in-progress', later) })
    expect(again.match(/type="status"/g)).toHaveLength(2)
    expect(summarizeBookTei(again, parser).statusChanges).toEqual([later, s.statusChange])
  })

  it('keeps the whole history on a text save, adds the changes of this session once, and never drops or doubles one', async () => {
    const history = setStatusChangeText(setStatusChangeText(ocrBook(LIST), WIP, parser), DONE, parser)
    const doc = await parseTEIXML(history)
    expect(headerBookStatusChanges(doc.originalHeader)).toEqual([DONE, WIP])
    // Plain text save: both records survive.
    const plain = generateTEIXML({ ...doc, originalHeader: withHeaderBookStatus(doc.originalHeader, 'done') })
    expect(summarizeBookTei(plain, parser).statusChanges).toEqual([DONE, WIP])
    // Two changes committed in this session (newest first), saved twice (the second save starts from the saved header).
    const session = [CHECKED, newStatusChange('todo', 'lead', new Date('2026-12-04T00:00:00Z'))]
    const first = generateTEIXML({ ...doc, originalHeader: withHeaderBookStatus(doc.originalHeader, 'checked', session) })
    expect(summarizeBookTei(first, parser).statusChanges).toEqual([...session, DONE, WIP])
    const reopened = await parseTEIXML(first)
    const second = generateTEIXML({ ...reopened, originalHeader: withHeaderBookStatus(reopened.originalHeader, 'checked', session) })
    expect(summarizeBookTei(second, parser).statusChanges).toEqual([...session, DONE, WIP])
    expect(second.match(/type="status"/g)).toHaveLength(4)
    // The other records of the list are untouched.
    expect(second).toContain('画像と照らして校正した。')
  })

  it('without a new record, keeps the one in the file', async () => {
    const withRecord = setStatusChangeText(ocrBook(LIST), DONE, parser)
    const doc = await parseTEIXML(withRecord)
    const saved = generateTEIXML({ ...doc, originalHeader: withHeaderBookStatus(doc.originalHeader, 'done') })
    expect(summarizeBookTei(saved, parser).statusChange).toEqual({ status: 'done', when: '2026-12-03T05:12:34Z', by: 'editor1' })
    expect(summarizeBookTei(saved, parser).statusChanges).toHaveLength(1)
  })

  it('an empty revisionDesc gets the record directly', async () => {
    const doc = await parseTEIXML(ocrBook('<revisionDesc/>'))
    const saved = generateTEIXML({ ...doc, originalHeader: withHeaderBookStatus(doc.originalHeader, 'done', DONE) })
    expect(summarizeBookTei(saved, parser).statusChange?.by).toBe('editor1')
  })
})

describe('genetic pages', () => {
  const PAGE: GePage = {
    title: 'T',
    authority: 'A',
    idno: 'p',
    sourceDesc: 'S',
    created: '2026-11-01T00:00:00Z',
    status: 'done',
    statusChanges: [{ status: 'done', when: '2026-12-03T05:12:34Z', by: 'editor1' }],
    graphic: 'https://i/p/full/full/0/default.jpg',
    width: 10,
    height: 20,
    layers: [],
  }

  it('the record round-trips, so the page stays editable', () => {
    const xml = serializeGePage(PAGE)
    expect(xml).toContain(statusChangeXml(DONE))
    expect(parseGePage(xml).statusChanges).toEqual(PAGE.statusChanges)
    expect(openGePage(xml)).toMatchObject({ ok: true, editable: true })
  })

  it('a history of several records round-trips in order, and a file with none or one record still opens', () => {
    const many: GePage = { ...PAGE, statusChanges: [CHECKED, DONE, WIP] }
    const xml = serializeGePage(many)
    expect(xml.match(/type="status"/g)).toHaveLength(3)
    expect(parseGePage(xml).statusChanges).toEqual([CHECKED, DONE, WIP])
    expect(serializeGePage(parseGePage(xml))).toBe(xml)
    expect(openGePage(xml)).toMatchObject({ ok: true, editable: true })
    const none = serializeGePage({ ...PAGE, statusChanges: undefined })
    expect(parseGePage(none).statusChanges).toBeUndefined()
    expect(openGePage(none)).toMatchObject({ ok: true, editable: true })
    expect(openGePage(serializeGePage(PAGE))).toMatchObject({ ok: true, editable: true })
  })

  it('the book view reads it from the page file', () => {
    expect(summarizePageTei(serializeGePage(PAGE)).statusChange).toEqual(PAGE.statusChanges![0])
    expect(summarizePageTei(serializeGePage({ ...PAGE, statusChanges: [CHECKED, DONE] })).statusChange).toEqual(CHECKED)
  })
})

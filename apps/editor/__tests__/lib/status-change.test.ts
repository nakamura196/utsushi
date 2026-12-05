// Who last changed a status, and when (docs/plans/status-by.md): one record shared by the OCR book files
// (file-per-book) and the genetic page files.

import {
  githubPersonUri,
  newStatusChange,
  readStatusChange,
  setStatusChangeText,
  statusChangeXml,
  StatusChangeError,
} from '@/lib/status-change'
import {
  bookIndexEntry,
  headerBookStatusChange,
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

  it('replaces the earlier record instead of adding another', () => {
    const once = setStatusChangeText(ocrBook(LIST), DONE, parser)
    const later = newStatusChange('in-progress', 'nakamura196', new Date('2026-12-04T00:00:00Z'))
    const twice = setStatusChangeText(once, later, parser)
    expect(twice.match(/type="status"/g)).toHaveLength(1)
    expect(twice).toBe(once.replace(statusChangeXml(DONE), statusChangeXml(later)))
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
    const two = ocrBook(`<revisionDesc>${statusChangeXml(DONE)}${statusChangeXml(DONE)}</revisionDesc>`)
    expect(() => setStatusChangeText(two, DONE, parser)).toThrow(/more than one status change/)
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

    // Reopened and saved again with a newer record: still one record.
    const reopened = await parseTEIXML(saved)
    expect(headerBookStatusChange(reopened.originalHeader)).toEqual(s.statusChange)
    const later = newStatusChange('in-progress', 'nakamura196', new Date('2026-12-04T00:00:00Z'))
    const again = generateTEIXML({ ...reopened, originalHeader: withHeaderBookStatus(reopened.originalHeader, 'in-progress', later) })
    expect(again.match(/type="status"/g)).toHaveLength(1)
    expect(summarizeBookTei(again, parser).statusChange?.by).toBe('nakamura196')
  })

  it('without a new record, keeps the one in the file', async () => {
    const withRecord = setStatusChangeText(ocrBook(LIST), DONE, parser)
    const doc = await parseTEIXML(withRecord)
    const saved = generateTEIXML({ ...doc, originalHeader: withHeaderBookStatus(doc.originalHeader, 'done') })
    expect(summarizeBookTei(saved, parser).statusChange).toEqual({ status: 'done', when: '2026-12-03T05:12:34Z', by: 'editor1' })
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
    statusChange: { status: 'done', when: '2026-12-03T05:12:34Z', by: 'editor1' },
    graphic: 'https://i/p/full/full/0/default.jpg',
    width: 10,
    height: 20,
    layers: [],
  }

  it('the record round-trips, so the page stays editable', () => {
    const xml = serializeGePage(PAGE)
    expect(xml).toContain(statusChangeXml(DONE))
    expect(parseGePage(xml).statusChange).toEqual(PAGE.statusChange)
    expect(openGePage(xml)).toMatchObject({ ok: true, editable: true })
  })

  it('the book view reads it from the page file', () => {
    expect(summarizePageTei(serializeGePage(PAGE)).statusChange).toEqual(PAGE.statusChange)
  })
})

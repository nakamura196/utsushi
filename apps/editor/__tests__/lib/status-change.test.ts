// Who last changed a status, and when (docs/plans/status-by.md): one record shared by the OCR book files
// (file-per-book) and the genetic page files.

import {
  assertOnlyStatusEdit,
  githubPersonUri,
  latestChangePerStatus,
  newStatusChange,
  readStatusChange,
  readStatusChanges,
  setStatusChangeText,
  statusChangeXml,
  StatusChangeError,
} from '@/lib/status-change'
import {
  bookIndexEntry,
  headerBookStatusChange,
  headerBookStatusChanges,
  setRevisionDescStatus,
  summarizeBookTei,
  withBookStatusChanges,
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

  it('adds a line for each change, newest first, and keeps the earlier ones', () => {
    const once = setStatusChangeText(ocrBook(LIST), DONE, parser)
    const later = newStatusChange('in-progress', 'nakamura196', new Date('2026-12-04T00:00:00Z'))
    const twice = setStatusChangeText(once, later, parser)
    expect(twice.match(/type="status"/g)).toHaveLength(2)
    expect(twice).toBe(once.replace('<listChange>\n', `<listChange>\n        ${statusChangeXml(later)}\n`))
    expect(readStatusChanges(revOf(twice)).map((c) => [c.status, c.by])).toEqual([
      ['in-progress', 'nakamura196'],
      ['done', 'editor1'],
    ])
    // The latest change is the first one.
    expect(readStatusChange(revOf(twice))?.status).toBe('in-progress')
    expect(() => assertOnlyStatusEdit(once, twice, later)).not.toThrow()
  })

  it('a cleared status is one more change, without @status', () => {
    const once = setStatusChangeText(ocrBook(LIST), DONE, parser)
    const cleared = setStatusChangeText(once, newStatusChange(null, 'editor1', new Date('2026-12-05T00:00:00Z')), parser)
    expect(readStatusChanges(revOf(cleared)).map((c) => c.status)).toEqual([undefined, 'done'])
  })

  it('the safety check refuses an edit that touches anything but the start tag and one line', () => {
    const before = setRevisionDescStatus(ocrBook(LIST), 'done', parser)
    const after = setStatusChangeText(before, DONE, parser)
    expect(() => assertOnlyStatusEdit(before, after, DONE)).not.toThrow()
    expect(() => assertOnlyStatusEdit(before, after.replace('大般若', '大般若経'), DONE)).toThrow(/more than/)
    expect(() => assertOnlyStatusEdit(before, after.replace('校正した。', '校正した'), DONE)).toThrow(/more than/)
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
      stages: { done: { by: 'editor1', at: '2026-12-03T05:12:34Z' } },
    })
  })
})

describe('the latest change for each status (index stages)', () => {
  const at = (day: number) => new Date(`2026-12-${String(day).padStart(2, '0')}T00:00:00Z`)
  it('counts the latest "done" when a book was sent back and done again', () => {
    // newest first: checked, done (again), in-progress (sent back), done, in-progress
    const changes = [
      newStatusChange('checked', 'lead', at(20)),
      newStatusChange('done', 'bob', at(19)),
      newStatusChange('in-progress', 'lead', at(18)),
      newStatusChange('done', 'alice', at(17)),
      newStatusChange('in-progress', 'alice', at(10)),
    ]
    expect(latestChangePerStatus(changes)).toEqual({
      checked: { by: 'lead', at: '2026-12-20T00:00:00Z' },
      done: { by: 'bob', at: '2026-12-19T00:00:00Z' },
      'in-progress': { by: 'lead', at: '2026-12-18T00:00:00Z' },
    })
  })

  it('a cleared status sets nothing, and an empty history has no stages', () => {
    expect(latestChangePerStatus([newStatusChange(null, 'lead', at(1))])).toEqual({})
    expect(latestChangePerStatus([])).toEqual({})
  })

  it('is read from the history in the file', () => {
    let xml = ocrBook(LIST)
    for (const [status, who, day] of [['in-progress', 'alice', 10], ['done', 'alice', 17], ['in-progress', 'lead', 18], ['done', 'bob', 19], ['checked', 'lead', 20]] as const) {
      xml = setStatusChangeText(xml, newStatusChange(status, who, at(day)), parser)
    }
    const entry = bookIndexEntry('docs/001-01.xml', xml, parser)
    expect(entry.stages?.done).toEqual({ by: 'bob', at: '2026-12-19T00:00:00Z' })
    expect(entry.stages?.['in-progress']?.by).toBe('lead')
    expect(entry.statusBy).toBe('lead')
  })

  it('a file written by the replace version (one record) reads as before', () => {
    const entry = bookIndexEntry('a.xml', setStatusChangeText(ocrBook(LIST), DONE, parser), parser)
    expect(entry.stages).toEqual({ done: { by: 'editor1', at: '2026-12-03T05:12:34Z' } })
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

    // Reopened and saved again with a newer change: the earlier one stays, the new one is first.
    const reopened = await parseTEIXML(saved)
    expect(headerBookStatusChange(reopened.originalHeader)).toEqual(s.statusChange)
    const later = newStatusChange('in-progress', 'nakamura196', new Date('2026-12-04T00:00:00Z'))
    const again = generateTEIXML({ ...reopened, originalHeader: withHeaderBookStatus(reopened.originalHeader, 'in-progress', later) })
    expect(again.match(/type="status"/g)).toHaveLength(2)
    expect(summarizeBookTei(again, parser).statusChange?.by).toBe('nakamura196')
    expect(headerBookStatusChanges(reopened.originalHeader)).toHaveLength(1)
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

describe('several changes in one session (withBookStatusChanges)', () => {
  it('writes all of them, newest first, and does not add one twice', async () => {
    const doc = await parseTEIXML(ocrBook(LIST))
    const first = newStatusChange('in-progress', 'alice', new Date('2026-12-04T00:00:00Z'))
    const second = newStatusChange('done', 'alice', new Date('2026-12-05T00:00:00Z'))
    const header = withBookStatusChanges(doc.originalHeader, 'done', [second, first])
    expect(headerBookStatusChanges(header).map((c) => c.status)).toEqual(['done', 'in-progress'])
    // Applied again to a header that has them already (the file was read again after a save): no duplicates.
    expect(headerBookStatusChanges(withBookStatusChanges(header, 'done', [second, first]))).toHaveLength(2)
    const saved = generateTEIXML({ ...doc, originalHeader: header })
    expect(readStatusChanges(revOf(saved)).map((c) => c.status)).toEqual(['done', 'in-progress'])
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
    statusChanges: [
      { status: 'done', when: '2026-12-03T05:12:34Z', by: 'editor1' },
      { status: 'in-progress', when: '2026-12-02T05:00:00Z', by: 'editor2' },
      { when: '2026-12-01T00:00:00Z', by: 'editor2' },
    ],
    graphic: 'https://i/p/full/full/0/default.jpg',
    width: 10,
    height: 20,
    layers: [],
  }

  it('the history round-trips (several changes, also a cleared one), so the page stays editable', () => {
    const xml = serializeGePage(PAGE)
    expect(xml).toContain(statusChangeXml(DONE))
    expect(parseGePage(xml).statusChanges).toEqual(PAGE.statusChanges)
    expect(openGePage(xml)).toMatchObject({ ok: true, editable: true })
  })

  it('the book view reads it from the page file', () => {
    const summary = summarizePageTei(serializeGePage(PAGE))
    expect(summary.statusChange).toEqual(PAGE.statusChanges![0])
    expect(summary.statusChanges).toEqual(PAGE.statusChanges)
  })
})

// Assignee (docs/plans/workflow-status.md (c)): a history of `change[@type="assignment"]` next to the status changes.

import {
  assertOnlyAssignmentEdit,
  assignmentChangeXml,
  assigneeFrom,
  assigneeText,
  currentAssignee,
  headerAssignmentChanges,
  newAssignmentChange,
  readAssignmentChanges,
  setAssignmentChangeText,
} from '@/lib/assignment-change'
import { assertOnlyStatusEdit, newStatusChange, readStatusChanges, setStatusChangeText, StatusChangeError } from '@/lib/status-change'
import { bookIndexEntry, headerBookAssignmentChanges, summarizeBookTei, withBookAssignmentChanges, withHeaderBookStatus } from '@/lib/ocr-books'
import { parseBooksIndex, serializeBooksIndex } from '@/lib/ocr-books'
import { ocrBooksCsv } from '@/lib/books-csv'
import { parseModeConfig } from '@/lib/editor-mode'
import { generateTEIXML, parseTEIXML } from '@/lib/tei-parser'

const parser = new DOMParser()
const TEI_NS = 'http://www.tei-c.org/ns/1.0'
const NOW = new Date('2026-12-09T00:00:00.123Z')
const A1 = newAssignmentChange({ login: 'corrector' }, 'lead', NOW)
const A2 = newAssignmentChange({ name: '山田 <太郎> & Co' }, 'lead', new Date('2026-12-10T00:00:00Z'))
const CLEAR = newAssignmentChange(null, 'lead', new Date('2026-12-11T00:00:00Z'))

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
  it('is one element: a GitHub account as @ref, free text as text, and a clear with no name', () => {
    expect(assignmentChangeXml(A1)).toBe('<change type="assignment" when="2026-12-09T00:00:00Z" who="https://github.com/lead"><name ref="https://github.com/corrector"/></change>')
    expect(assignmentChangeXml(A2)).toBe('<change type="assignment" when="2026-12-10T00:00:00Z" who="https://github.com/lead"><name>山田 &lt;太郎&gt; &amp; Co</name></change>')
    expect(assignmentChangeXml(CLEAR)).toBe('<change type="assignment" when="2026-12-11T00:00:00Z" who="https://github.com/lead"/>')
  })
  it('refuses something that is not a GitHub login', () => {
    expect(() => newAssignmentChange({ login: 'a b' }, 'lead', NOW)).toThrow(StatusChangeError)
    expect(() => newAssignmentChange({ login: 'x' }, 'not a login', NOW)).toThrow(StatusChangeError)
    expect(assigneeFrom('  ', false)).toBeNull()
    expect(assigneeFrom(' 山田  太郎 ', false)).toEqual({ name: '山田 太郎' })
    expect(assigneeText({ login: 'a' })).toBe('a')
  })
})

describe('setAssignmentChangeText (file-per-book: one line is inserted, nothing else moves)', () => {
  it('goes first in listChange and reads back as the current assignee', () => {
    const out = setAssignmentChangeText(ocrBook(LIST), A1, parser)
    expect(() => assertOnlyAssignmentEdit(ocrBook(LIST), out, A1)).not.toThrow()
    const changes = readAssignmentChanges(revOf(out))
    expect(changes).toEqual([{ when: '2026-12-09T00:00:00Z', by: 'lead', assignee: { login: 'corrector' } }])
    expect(currentAssignee(changes)).toBe('corrector')
  })

  it('keeps a history: the latest wins, free text is read back as written, a clear ends it', () => {
    let xml = setAssignmentChangeText(ocrBook(LIST), A1, parser)
    xml = setAssignmentChangeText(xml, A2, parser)
    expect(currentAssignee(readAssignmentChanges(revOf(xml)))).toBe('山田 <太郎> & Co')
    xml = setAssignmentChangeText(xml, CLEAR, parser)
    const all = readAssignmentChanges(revOf(xml))
    expect(all).toHaveLength(3)
    expect(currentAssignee(all)).toBeUndefined()
  })

  it('does not disturb status changes, and a status change does not disturb assignments', () => {
    const done = newStatusChange('done', 'corrector', new Date('2026-12-08T00:00:00Z'))
    const s1 = setStatusChangeText(ocrBook(LIST), done, parser)
    const a1 = setAssignmentChangeText(s1, A1, parser)
    expect(readStatusChanges(revOf(a1))).toEqual([{ status: 'done', when: '2026-12-08T00:00:00Z', by: 'corrector' }])
    expect(readAssignmentChanges(revOf(a1))).toHaveLength(1)
    // A status change after the assignment: the assignment line and the earlier status line stay.
    const later = newStatusChange('checked', 'lead', new Date('2026-12-12T00:00:00Z'))
    const s2 = setStatusChangeText(a1, later, parser)
    expect(readStatusChanges(revOf(s2)).map((c) => c.status)).toEqual(['checked', 'done'])
    expect(readAssignmentChanges(revOf(s2))).toHaveLength(1)
    expect(() => assertOnlyStatusEdit(a1, s2, later)).not.toThrow()
    // The strict checks refuse each other's edits.
    const strict = a1.replace('<revisionDesc>', '<revisionDesc status="done">')
    expect(() => assertOnlyAssignmentEdit(ocrBook(LIST), setAssignmentChangeText(strict, A2, parser), A2)).toThrow(/more than one line/)
  })

  it('the safety check refuses an edit that touches anything else', () => {
    const out = setAssignmentChangeText(ocrBook(LIST), A1, parser)
    expect(() => assertOnlyAssignmentEdit(ocrBook(LIST), out.replace('大般若', '大般若経'), A1)).toThrow(/more than/)
    expect(() => assertOnlyAssignmentEdit(ocrBook(LIST), ocrBook(LIST), A1)).toThrow(/does not contain/)
  })

  it('works with change elements directly in revisionDesc and with an empty revisionDesc', () => {
    const direct = ocrBook('<revisionDesc>\n      <change when="2025-07-03">校正した。</change>\n    </revisionDesc>')
    const out = setAssignmentChangeText(direct, A1, parser)
    expect(readAssignmentChanges(revOf(out))).toHaveLength(1)
    expect(out).toContain('校正した。')
    const empty = setAssignmentChangeText(ocrBook('<revisionDesc/>'), A1, parser)
    expect(readAssignmentChanges(revOf(empty))).toHaveLength(1)
    expect(() => setAssignmentChangeText(ocrBook(''), A1, parser)).toThrow(/no <revisionDesc>/)
  })
})

describe('the index', () => {
  it('carries the current assignee, read from the file, and it survives write and read', () => {
    const xml = setAssignmentChangeText(setAssignmentChangeText(ocrBook(LIST), A1, parser), A2, parser)
    const entry = bookIndexEntry('docs/001-01.xml', xml, parser)
    expect(entry.assignee).toBe('山田 <太郎> & Co')
    expect(summarizeBookTei(xml, parser).assignmentChanges).toHaveLength(2)
    const back = parseBooksIndex(serializeBooksIndex({ version: 2, books: { '001-01': entry } }))
    expect(back.books['001-01'].assignee).toBe('山田 <太郎> & Co')
    // A cleared assignment has none; a book never assigned has none.
    expect(bookIndexEntry('f', setAssignmentChangeText(xml, CLEAR, parser), parser).assignee).toBeUndefined()
    expect(bookIndexEntry('f', ocrBook(LIST), parser).assignee).toBeUndefined()
  })
  it('rejects a non-string assignee', () => {
    expect(() => parseBooksIndex('{"version":2,"books":{"a":{"file":"a.xml","title":"t","pages":1,"assignee":3}}}')).toThrow(/assignee/)
  })
})

describe('the OCR editor header (xml2js): a later text save keeps the assignment', () => {
  it('writes it next to a status change, reads it back, and does not add it twice', async () => {
    const doc = await parseTEIXML(ocrBook(LIST))
    const done = newStatusChange('done', 'corrector', new Date('2026-12-08T00:00:00Z'))
    let header = withHeaderBookStatus(doc.originalHeader, 'done', done)
    header = withBookAssignmentChanges(header, [A2, A1])
    expect(headerBookAssignmentChanges(header).map((c) => assigneeText(c.assignee))).toEqual(['山田 <太郎> & Co', 'corrector'])
    expect(headerBookAssignmentChanges(withBookAssignmentChanges(header, [A2, A1]))).toHaveLength(2)
    const saved = generateTEIXML({ ...doc, originalHeader: header })
    const s = summarizeBookTei(saved, parser)
    expect(s.status).toBe('done')
    expect(s.statusChange?.by).toBe('corrector')
    expect(s.assignmentChanges?.map((c) => assigneeText(c.assignee))).toEqual(['山田 <太郎> & Co', 'corrector'])
    expect(headerAssignmentChanges((header as { revisionDesc: unknown }).revisionDesc)).toHaveLength(2)
    // Reopened: the same list.
    const reopened = await parseTEIXML(saved)
    expect(headerBookAssignmentChanges(reopened.originalHeader).map((c) => assigneeText(c.assignee))).toEqual(['山田 <太郎> & Co', 'corrector'])
  })
})

describe('the CSV and the config', () => {
  const rows = [['001-01', { file: 'docs/001-01.xml', title: 'A', pages: 1, assignee: 'corrector' }], ['001-02', { file: 'docs/001-02.xml', title: 'B', pages: 1 }]] as const
  const opts = { statusLabel: () => '', editorUrl: (f: string) => f }
  it('has an assignee column only when assignment is on', () => {
    const off = ocrBooksCsv(rows, opts).slice(1).split('\r\n')
    expect(off[0]).not.toContain('assignee')
    const on = ocrBooksCsv(rows, { ...opts, assignment: true }).slice(1).split('\r\n')
    expect(on[0].endsWith(',editor_url,assignee')).toBe(true)
    expect(on[1].endsWith(',docs/001-01.xml,corrector')).toBe(true)
    expect(on[2].endsWith(',docs/001-02.xml,')).toBe(true)
  })
  it('"assignment" is off unless true, and must be a boolean', () => {
    expect(parseModeConfig('{"mode":"ocr"}').assignment).toBeUndefined()
    expect(parseModeConfig('{"mode":"ocr","assignment":false}').assignment).toBeUndefined()
    expect(parseModeConfig('{"mode":"ocr","assignment":true}').assignment).toBe(true)
    expect(() => parseModeConfig('{"mode":"ocr","assignment":"yes"}')).toThrow(/assignment/)
  })
})

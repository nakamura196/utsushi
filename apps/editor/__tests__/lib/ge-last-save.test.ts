import { describe, expect, it } from 'vitest'
import { parseGePage, serializeGePage, type GePage } from '@/lib/ge-profile'
import { summarizePageTei } from '@/lib/books'
import { canvasListCsv } from '@/lib/books-csv'

// Who saved a page last: `change[@type="modified"]/@who`, shown in the book page's "Last saved" column.

const PAGE: GePage = {
  title: 'T',
  authority: 'A',
  idno: 'p',
  sourceDesc: 'S',
  created: '2026-11-01T00:00:00Z',
  updated: '2026-12-03T05:12:34Z',
  graphic: 'https://i/p/full/full/0/default.jpg',
  width: 10,
  height: 20,
  layers: [],
}

describe('modified change with who', () => {
  it('writes who as a GitHub URL when a login is given, and round-trips', () => {
    const xml = serializeGePage({ ...PAGE, updatedBy: 'editor1' })
    expect(xml).toContain('<change type="modified" when="2026-12-03T05:12:34Z" who="https://github.com/editor1"/>')
    const back = parseGePage(xml)
    expect(back.updated).toBe('2026-12-03T05:12:34Z')
    expect(back.updatedBy).toBe('editor1')
    expect(serializeGePage(back)).toBe(xml)
  })

  it('omits who without a login, and still reads files written that way', () => {
    const xml = serializeGePage(PAGE)
    expect(xml).toContain('<change type="modified" when="2026-12-03T05:12:34Z"/>')
    expect(xml).not.toContain('who=')
    const back = parseGePage(xml)
    expect(back.updated).toBe('2026-12-03T05:12:34Z')
    expect(back.updatedBy).toBeUndefined()
  })
})

describe('summarizePageTei lastSave', () => {
  it('reads when and by of the modified change', () => {
    const s = summarizePageTei(serializeGePage({ ...PAGE, updatedBy: 'editor1' }))
    expect(s.lastSave).toEqual({ at: '2026-12-03T05:12:34Z', by: 'editor1' })
  })

  it('takes the latest modified change and ignores a who that is not a GitHub account', () => {
    const xml = serializeGePage(PAGE).replace(
      '<change type="modified" when="2026-12-03T05:12:34Z"/>',
      '<change type="modified" when="2026-11-02T00:00:00Z" who="https://github.com/old"/>\n      <change type="modified" when="2026-12-03T05:12:34Z" who="someone"/>',
    )
    expect(summarizePageTei(xml).lastSave).toEqual({ at: '2026-12-03T05:12:34Z' })
  })

  it('works for a file with no who, and has no lastSave without a modified change', () => {
    expect(summarizePageTei(serializeGePage(PAGE)).lastSave).toEqual({ at: '2026-12-03T05:12:34Z' })
    expect(summarizePageTei(serializeGePage({ ...PAGE, updated: undefined })).lastSave).toBeUndefined()
  })
})

describe('canvasListCsv saves', () => {
  const row = { book: 'b', canvas: 'b/p.xml', n: 1, status: null, editorUrl: 'https://e' }
  const options = { statusLabel: () => '' }

  it('adds saved_by and saved_at when a row carries a save', () => {
    const csv = canvasListCsv([{ ...row, savedBy: 'editor1', savedAt: '2026-12-03T05:12:34Z' }], options)
    expect(csv).toContain('editor_url,saved_by,saved_at')
    expect(csv).toContain('editor1,2026-12-03T05:12:34Z')
  })

  it('keeps the old columns when no row has one (file-per-book)', () => {
    expect(canvasListCsv([row], options)).not.toContain('saved_by')
  })
})

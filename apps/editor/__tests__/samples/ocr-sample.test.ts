import { readFileSync } from 'fs'
import { join } from 'path'
import { parseTEIXML } from '@/lib/tei-parser'

const dir = join(process.cwd(), 'public/samples/ocr-sample')
const read = (name: string) => readFileSync(join(dir, name), 'utf-8')

// The "English Sample" option loads the full, transcribed OCR result.
describe('ocr-sample (filled — the English Sample)', () => {
  it('parses into pages with zones AND filled lines, same-origin images', async () => {
    const doc = await parseTEIXML(read('tei.xml'))

    expect(doc.pages).toHaveLength(2)
    for (const page of doc.pages) {
      expect(page.zones).toHaveLength(8)
      expect(page.lines.length).toBeGreaterThan(0)
      // Lines carry transcribed text (matching tei-tools).
      expect(page.lines.some((l) => l.text.trim().length > 0)).toBe(true)
      // Image is vendored same-origin so canvas cropping is CORS-safe.
      expect(page.graphic?.url).toMatch(/^\/samples\/ocr-sample\/images\/f\d\.png$/)
    }
    expect(doc.pages[0].lines[0].text).toContain('On the Composition of TEI')
  })

  it('links every line to a zone via corresp', async () => {
    const doc = await parseTEIXML(read('tei.xml'))
    const zoneIds = new Set(doc.pages.flatMap((p) => p.zones.map((z) => `#${z.id}`)))
    const lineCorresps = doc.pages.flatMap((p) => p.lines.map((l) => l.corresp))
    expect(lineCorresps.every((c) => zoneIds.has(c))).toBe(true)
  })
})

// Demo-only variant: zones present, lines empty (per-zone OCR "empty → filled").
describe('ocr-sample (empty variant)', () => {
  it('has 8 zones per page but all line text empty', async () => {
    const doc = await parseTEIXML(read('tei-empty.xml'))
    expect(doc.pages).toHaveLength(2)
    for (const page of doc.pages) {
      expect(page.zones).toHaveLength(8)
      expect(page.lines.length).toBeGreaterThan(0)
      expect(page.lines.every((l) => l.text.trim() === '')).toBe(true)
    }
  })
})

// Demo-only variant: page images only, no zones (full-page OCR start state).
describe('ocr-sample (blank variant)', () => {
  it('parses into pages with images but NO zones/lines', async () => {
    const doc = await parseTEIXML(read('tei-blank.xml'))
    expect(doc.pages).toHaveLength(2)
    for (const page of doc.pages) {
      expect(page.zones).toHaveLength(0)
      expect(page.lines).toHaveLength(0)
      expect(page.graphic?.url).toMatch(/^\/samples\/ocr-sample\/images\/f\d\.png$/)
    }
  })
})

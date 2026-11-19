import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  canonicalLines,
  firstDifference,
  openGePage,
  parseGePage,
  serializeGePage,
  shapeBounds,
  type GePage,
} from '@/lib/ge-profile'
import { buildPageTei } from '@/lib/books'

// A page as ge_editor's buildProfileTei writes it: every shape kind, tags, notes,
// a sign whose own layer field disagrees, an empty layer, a layer without colour
// and an unlisted layer.
const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Sample &amp; page</title>
      </titleStmt>
      <publicationStmt>
        <authority>GE Editor</authority>
        <idno type="ge-editor">sample</idno>
      </publicationStmt>
      <sourceDesc>
        <p>Transcribed in GE Editor.</p>
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="ge-editor-tei-profile" version="1">
          <label>GE Editor TEI profile</label>
        </application>
      </appInfo>
      <tagsDecl>
        <rendition xml:id="r_L_a" scheme="css">color: #ff0000</rendition>
      </tagsDecl>
    </encodingDesc>
    <profileDesc>
      <creation>
        <listChange ordered="true">
          <change xml:id="ch_L_a" n="Stage A"/>
          <change xml:id="ch_L_b" n="Stage B"/>
          <change xml:id="ch_L_c" n=""/>
        </listChange>
      </creation>
    </profileDesc>
    <revisionDesc>
      <change type="created" when="2024-01-01T00:00:00Z"/>
      <change type="modified" when="2024-02-01T00:00:00Z"/>
    </revisionDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="1000" lry="2000">
      <graphic url="https://example.org/iiif/p1/full/full/0/default.jpg"/>
      <zone type="layer" xml:id="L_a" n="Stage A" change="#ch_L_a" rendition="#r_L_a">
        <zone type="sign" xml:id="z_1" ulx="10.5" uly="20" lrx="110.5" lry="70" ana="A B">
          <seg>Je &lt;suis&gt;</seg>
        </zone>
        <note corresp="#z_1">first note</note>
        <note corresp="#z_1">second note</note>
        <zone type="sign" subtype="polygon" xml:id="z_2" corresp="#L_b">
          <path points="1,2 3,4 5,6"/>
          <seg></seg>
        </zone>
        <zone type="sign" subtype="freehand" xml:id="z_3">
          <path points="100,200 110,190 120,230"/>
          <seg>stroke</seg>
        </zone>
        <zone type="sign" subtype="polyline" xml:id="z_4">
          <path points="0,0 10,10"/>
          <seg>line</seg>
        </zone>
      </zone>
      <zone type="layer" xml:id="L_b" n="Stage B" change="#ch_L_b"/>
      <zone type="layer" subtype="unlisted" xml:id="L_c" n="" change="#ch_L_c">
        <zone type="sign" xml:id="z_5" ulx="0" uly="0" lrx="1" lry="1">
          <seg>kept</seg>
        </zone>
      </zone>
    </surface>
  </facsimile>
</TEI>
`

describe('parseGePage', () => {
  it('reads layers, signs, shapes, tags and notes', () => {
    const p = parseGePage(SAMPLE)
    expect(p.title).toBe('Sample & page')
    expect(p.width).toBe(1000)
    expect(p.height).toBe(2000)
    expect(p.layers.map((l) => [l.id, l.name, l.color, l.unlisted])).toEqual([
      ['L_a', 'Stage A', '#ff0000', false],
      ['L_b', 'Stage B', undefined, false],
      ['L_c', '', undefined, true],
    ])
    const [s1, s2, s3, s4] = p.layers[0].signs
    expect(s1).toEqual({
      id: 'z_1',
      shape: { kind: 'rect', ulx: 10.5, uly: 20, lrx: 110.5, lry: 70 },
      text: 'Je <suis>',
      tags: ['A', 'B'],
      notes: ['first note', 'second note'],
      corresp: undefined,
    })
    expect(s2.shape).toEqual({ kind: 'polygon', points: [[1, 2], [3, 4], [5, 6]] })
    expect(s2.corresp).toBe('L_b')
    expect(s3.shape.kind).toBe('freehand')
    expect(s4.shape.kind).toBe('polyline')
    expect(shapeBounds(s3.shape)).toEqual({ x: 100, y: 190, w: 20, h: 40 })
  })

  it('rejects files that are not profile v1', () => {
    expect(openGePage('<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader/></TEI>')).toMatchObject({ ok: false })
    expect(openGePage('<not-xml')).toMatchObject({ ok: false })
    expect(openGePage(SAMPLE.replace('version="1"', 'version="2"'))).toMatchObject({ ok: false })
  })
})

describe('round trip', () => {
  it('writes the sample back byte for byte', () => {
    expect(serializeGePage(parseGePage(SAMPLE))).toBe(SAMPLE)
    expect(openGePage(SAMPLE)).toMatchObject({ ok: true, editable: true })
  })

  it('accepts an empty page from the book view (Stage 2), with sameAs', () => {
    const xml = buildPageTei(
      { name: 'book', title: 'Ms. fr. 225' },
      {
        name: 'f001r',
        label: 'f. 1r',
        graphic: 'https://example.org/iiif/x/full/full/0/default.jpg',
        width: 3000,
        height: 4000,
        canvas: 'https://example.org/canvas/1',
        manifest: 'https://example.org/manifest',
      },
      new Date('2026-11-18T00:00:00Z'),
    )
    const opened = openGePage(xml)
    expect(opened).toMatchObject({ ok: true, editable: true })
    if (opened.ok) {
      expect(opened.page.canvas).toBe('https://example.org/canvas/1')
      expect(opened.page.manifest).toBe('https://example.org/manifest')
      expect(opened.page.layers).toEqual([])
      expect(serializeGePage(opened.page)).toBe(xml)
    }
  })

  it('makes a page read-only when it holds something the model cannot', () => {
    const cases = [
      SAMPLE.replace('<seg>kept</seg>', '<seg>kept <hi>bold</hi></seg>'),
      SAMPLE.replace('<facsimile>', '<!-- a comment --><facsimile>'),
      SAMPLE.replace('xml:id="z_4"', 'xml:id="z_4" rend="x"'),
      SAMPLE.replace('</surface>', '<zone type="layer" xml:id="L_d" n="d" change="#ch_other"/></surface>'),
      SAMPLE.replace('<note corresp="#z_1">second note</note>', '<note>loose</note>'),
      SAMPLE.replace('ulx="10.5"', 'ulx="10.50"'),
      SAMPLE.replace('</revisionDesc>', '<change type="modified" when="2025-01-01"/></revisionDesc>'),
      SAMPLE.replace('<sourceDesc>', '<sourceDesc><bibl>x</bibl>'),
    ]
    for (const xml of cases) {
      const opened = openGePage(xml)
      expect(opened.ok).toBe(true)
      expect(opened.ok && opened.editable).toBe(false)
    }
  })

  it('ignores whitespace and attribute order', () => {
    const reordered = SAMPLE.replace(
      '<zone type="sign" xml:id="z_5" ulx="0" uly="0" lrx="1" lry="1">',
      '<zone   lry="1" lrx="1" uly="0" ulx="0" xml:id="z_5"\n type="sign" >',
    )
    expect(firstDifference(SAMPLE, reordered)).toBeNull()
    expect(openGePage(reordered)).toMatchObject({ ok: true, editable: true })
  })

  it('keeps edits to the model', () => {
    const p: GePage = parseGePage(SAMPLE)
    p.layers[0].signs[0].text = 'changed'
    const again = parseGePage(serializeGePage(p))
    expect(again.layers[0].signs[0].text).toBe('changed')
    expect(canonicalLines(serializeGePage(again))).toEqual(canonicalLines(serializeGePage(p)))
  })
})

// Optional: check real files (e.g. ge_editor's Firestore export converted with
// scripts/tei/convert-backup.ts). Not committed; run with
//   GE_TEI_DIR=<dir> pnpm vitest run __tests__/lib/ge-profile.test.ts
const dir = process.env.GE_TEI_DIR
describe.runIf(Boolean(dir))('round trip on files in GE_TEI_DIR', () => {
  const files = dir ? fs.readdirSync(dir).filter((f) => f.endsWith('.xml')) : []
  it.each(files)('%s', (f) => {
    const xml = fs.readFileSync(path.join(dir!, f), 'utf8')
    const opened = openGePage(xml)
    if (!opened.ok) throw new Error(opened.error)
    if (!opened.editable) throw new Error(JSON.stringify(opened.difference))
  })
})

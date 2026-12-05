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

  it('rejects files that are not profile v1 or v2', () => {
    expect(openGePage('<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader/></TEI>')).toMatchObject({ ok: false })
    expect(openGePage('<not-xml')).toMatchObject({ ok: false })
    expect(openGePage(SAMPLE.replace('version="1"', 'version="3"'))).toMatchObject({ ok: false })
  })
})

const SAMPLE_V2 = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Sample v2</title>
      </titleStmt>
      <publicationStmt>
        <authority>GE Editor</authority>
        <idno type="ge-editor">sample-v2</idno>
      </publicationStmt>
      <sourceDesc>
        <p>Transcribed in GE Editor.</p>
      </sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="ge-editor-tei-profile" version="2">
          <label>GE Editor TEI profile</label>
        </application>
      </appInfo>
      <tagsDecl>
        <rendition xml:id="r_L_a" scheme="css">color: #ff0000</rendition>
        <rendition xml:id="ts_page" scheme="css">font-size: 40px</rendition>
      </tagsDecl>
    </encodingDesc>
    <profileDesc>
      <creation>
        <listChange ordered="true">
          <change xml:id="ch_L_a" n="Stage A"/>
        </listChange>
      </creation>
    </profileDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="3117" lry="4745">
      <graphic url="https://example.org/iiif/p1/full/full/0/default.jpg"/>
      <zone type="layer" xml:id="L_a" n="Stage A" change="#ch_L_a" rendition="#r_L_a">
        <zone type="sign" xml:id="z_a" ulx="210" uly="352" lrx="388" lry="401">
          <seg>rien</seg>
        </zone>
        <zone type="sign" xml:id="z_b" ulx="402" uly="349" lrx="470" lry="398">
          <seg>de</seg>
        </zone>
        <zone type="sign" subtype="polyline" xml:id="z_strike">
          <path points="210,375 388,375"/>
          <seg type="label">line_strike</seg>
        </zone>
      </zone>
      <zone type="lines" rendition="#ts_page">
        <zone type="line" xml:id="ln_k3f9a2c1" n="1">
          <path type="baseline" points="200,392 2890,392"/>
          <zone type="word" corresp="#z_a"/>
          <zone type="word" corresp="#z_b" ulx="420" style="font-size: 36px"/>
        </zone>
        <zone type="line" xml:id="ln_p0q7m4d2" n="2" style="font-size: 32px">
          <path type="baseline" points="380,330 760,330"/>
        </zone>
      </zone>
    </surface>
  </facsimile>
</TEI>
`

describe('profile v2 (lines and seg@type=label)', () => {
  it('parses and round-trips v2 byte for byte', () => {
    const p = parseGePage(SAMPLE_V2)
    expect(p.profileVersion).toBe('2')
    expect(p.typesetFontSize).toBe(40)
    expect(p.layers[0].signs[0].isLabel).toBeUndefined()
    expect(p.layers[0].signs[2].isLabel).toBe(true)
    expect(p.lines).toEqual([
      {
        id: 'ln_k3f9a2c1',
        n: '1',
        baseline: [
          [200, 392],
          [2890, 392],
        ],
        words: [{ signId: 'z_a' }, { signId: 'z_b', ulx: 420, fontSize: 36 }],
      },
      {
        id: 'ln_p0q7m4d2',
        n: '2',
        baseline: [
          [380, 330],
          [760, 330],
        ],
        fontSize: 32,
        words: [],
      },
    ])
    expect(serializeGePage(p)).toBe(SAMPLE_V2)
    expect(openGePage(SAMPLE_V2)).toMatchObject({ ok: true, editable: true })
  })

  it('promotes a v1 page to v2 when lines or label signs are added', () => {
    const p = parseGePage(SAMPLE)
    p.layers[0].signs[3].isLabel = true
    const xml = serializeGePage(p)
    expect(xml).toContain('version="2"')
    expect(xml).toContain('<seg type="label">line</seg>')
    expect(openGePage(xml)).toMatchObject({ ok: true, editable: true })
  })

  it('marks v2 files read-only when line invariants or markup are violated', () => {
    const invalidCases = [
      // Sign in two lines
      SAMPLE_V2.replace(
        '<path type="baseline" points="380,330 760,330"/>',
        '<path type="baseline" points="380,330 760,330"/>\n          <zone type="word" corresp="#z_a"/>',
      ),
      // Same sign twice in one line
      SAMPLE_V2.replace(
        '<zone type="word" corresp="#z_a"/>',
        '<zone type="word" corresp="#z_a"/>\n          <zone type="word" corresp="#z_a"/>',
      ),
      // Unknown sign id
      SAMPLE_V2.replace('corresp="#z_b"', 'corresp="#z_missing"'),
      // Label sign placed in a line
      SAMPLE_V2.replace('corresp="#z_b"', 'corresp="#z_strike"'),
      // Duplicate line xml:id
      SAMPLE_V2.replace('xml:id="ln_p0q7m4d2"', 'xml:id="ln_k3f9a2c1"'),
      // Baseline with fewer than 2 points
      SAMPLE_V2.replace('points="380,330 760,330"', 'points="380,330"'),
      // v1 marker with v2 lines
      SAMPLE_V2.replace('version="2"', 'version="1"'),
      // Unexpected style CSS property
      SAMPLE_V2.replace('style="font-size: 32px"', 'style="font-size: 32px; color: red"'),
      // Unknown seg/@type
      SAMPLE_V2.replace('<seg type="label">', '<seg type="other">'),
      // Two zone[@type="lines"] blocks
      SAMPLE_V2.replace('</surface>', '      <zone type="lines"/>\n    </surface>'),
    ]
    for (const xml of invalidCases) {
      const opened = openGePage(xml)
      expect(opened.ok).toBe(true)
      expect(opened.ok && opened.editable).toBe(false)
    }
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

  it('round-trips revisionDesc/@status, also a value that is not in the status list', () => {
    for (const st of ['todo', 'in-progress', 'done'] as const) {
      const p: GePage = parseGePage(SAMPLE)
      p.status = st
      const xml = serializeGePage(p)
      expect(xml).toContain(`<revisionDesc status="${st}">`)
      const opened = openGePage(xml)
      expect(opened).toMatchObject({ ok: true, editable: true })
      if (opened.ok) expect(opened.page.status).toBe(st)
    }
    // A value no list names (a renamed id, a typo from another tool) stays as it is; it is not dropped.
    const unknownStatus = SAMPLE.replace('<revisionDesc>', '<revisionDesc status="archived">')
    const opened = openGePage(unknownStatus)
    expect(opened).toMatchObject({ ok: true, editable: true })
    if (opened.ok) {
      expect(opened.page.status).toBe('archived')
      expect(serializeGePage(opened.page)).toContain('<revisionDesc status="archived">')
    }
  })

  it('round-trips sourceDesc/msDesc with physical leaf dimensions (mm) and rejects unexpected markup', () => {
    const msDescBlock = `<sourceDesc>
        <msDesc>
          <msIdentifier>
            <repository>Bibliothèque de Genève</repository>
            <idno>Ms. fr. 225</idno>
          </msIdentifier>
          <physDesc>
            <objectDesc>
              <supportDesc>
                <extent>
                  <dimensions type="leaf" unit="mm">
                    <height>220</height>
                    <width>165</width>
                  </dimensions>
                </extent>
              </supportDesc>
            </objectDesc>
          </physDesc>
        </msDesc>
      </sourceDesc>`
    const withMsDescOnly = SAMPLE.replace(
      '<sourceDesc>\n        <p>Transcribed in GE Editor.</p>\n      </sourceDesc>',
      msDescBlock,
    )
    const openedOnly = openGePage(withMsDescOnly)
    expect(openedOnly).toMatchObject({ ok: true, editable: true })
    if (openedOnly.ok) {
      expect(openedOnly.page.msDesc).toEqual({
        repository: 'Bibliothèque de Genève',
        idno: 'Ms. fr. 225',
        dimensions: { width: 165, height: 220 },
      })
      expect(openedOnly.page.sourceDesc).toBe('')
    }

    // Both <p> and <msDesc> together also round-trip cleanly
    const withBoth = SAMPLE.replace(
      '<sourceDesc>\n        <p>Transcribed in GE Editor.</p>\n      </sourceDesc>',
      msDescBlock.replace('<sourceDesc>', '<sourceDesc>\n        <p>Transcribed in GE Editor.</p>'),
    )
    expect(openGePage(withBoth)).toMatchObject({ ok: true, editable: true })

    // Unexpected unit="cm" is caught as read-only rather than silently dropped
    const badUnit = withMsDescOnly.replace('unit="mm"', 'unit="cm"')
    const openedBad = openGePage(badUnit)
    expect(openedBad.ok).toBe(true)
    expect(openedBad.ok && openedBad.editable).toBe(false)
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

import { parseTEIXML, generateTEIXML } from '@/lib/tei-parser'
import { TEIDocument } from '@/types/tei'

describe('TEI Parser', () => {
  const sampleTEI = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Test Document</title>
        <author>Test Author</author>
      </titleStmt>
      <publicationStmt>
        <date>2024-01-01</date>
      </publicationStmt>
    </fileDesc>
  </teiHeader>
  <facsimile sameAs="https://example.com/manifest">
    <surface xml:id="surface1" n="1" ulx="0" uly="0" lrx="1000" lry="1500">
      <graphic url="https://example.com/image1.jpg" width="1000px" height="1500px"/>
      <zone xml:id="zone1" ulx="100" uly="100" lrx="200" lry="200"/>
      <zone xml:id="zone2" ulx="100" uly="300" lrx="200" lry="400"/>
    </surface>
  </facsimile>
  <text>
    <body>
      <p>
        <pb n="1"/>
        <lb corresp="#zone1" n="1" type="line"/>First line
        <lb corresp="#zone2" n="2" type="line" subtype="heading"/>Second line
      </p>
    </body>
  </text>
</TEI>`

  describe('parseTEIXML', () => {
    it('parses metadata correctly', async () => {
      const doc = await parseTEIXML(sampleTEI)
      
      expect(doc.metadata?.title).toBe('Test Document')
      expect(doc.metadata?.author).toBe('Test Author')
      expect(doc.metadata?.date).toBe('2024-01-01')
    })

    it('parses facsimile attributes', async () => {
      const doc = await parseTEIXML(sampleTEI)
      
      expect(doc.facsimileSameAs).toBe('https://example.com/manifest')
    })

    it('parses pages correctly', async () => {
      const doc = await parseTEIXML(sampleTEI)
      
      expect(doc.pages).toHaveLength(1)
      expect(doc.pages[0].id).toBe('surface1')
      expect(doc.pages[0].n).toBe('1')
      expect(doc.pages[0].ulx).toBe(0)
      expect(doc.pages[0].uly).toBe(0)
      expect(doc.pages[0].lrx).toBe(1000)
      expect(doc.pages[0].lry).toBe(1500)
    })

    it('parses graphic information', async () => {
      const doc = await parseTEIXML(sampleTEI)
      
      expect(doc.pages[0].graphic?.url).toBe('https://example.com/image1.jpg')
      expect(doc.pages[0].graphic?.width).toBe('1000px')
      expect(doc.pages[0].graphic?.height).toBe('1500px')
    })

    it('parses zones correctly', async () => {
      const doc = await parseTEIXML(sampleTEI)
      
      expect(doc.pages[0].zones).toHaveLength(2)
      expect(doc.pages[0].zones[0]).toEqual({
        id: 'zone1',
        ulx: 100,
        uly: 100,
        lrx: 200,
        lry: 200,
        text: ''
      })
    })

    it('parses lines correctly', async () => {
      const doc = await parseTEIXML(sampleTEI)
      
      // Parser extracts text after each line break
      expect(doc.pages[0].lines).toHaveLength(2)
      
      // First line
      expect(doc.pages[0].lines[0].corresp).toBe('#zone1')
      expect(doc.pages[0].lines[0].n).toBe('1')
      expect(doc.pages[0].lines[0].type).toBe('line')
      expect(doc.pages[0].lines[0].subtype).toBeUndefined()
      expect(doc.pages[0].lines[0].text).toBe('First line')
      
      // Second line
      expect(doc.pages[0].lines[1].corresp).toBe('#zone2')
      expect(doc.pages[0].lines[1].n).toBe('2')
      expect(doc.pages[0].lines[1].type).toBe('line')
      expect(doc.pages[0].lines[1].subtype).toBe('heading')
      expect(doc.pages[0].lines[1].text).toBe('Second line')
    })

    it('assigns a unique stable id to every line', async () => {
      const doc = await parseTEIXML(sampleTEI)
      const ids = doc.pages.flatMap(p => p.lines.map(l => l.id))
      // Every line has a non-empty id, and all ids are distinct.
      expect(ids.every(id => typeof id === 'string' && id.length > 0)).toBe(true)
      expect(new Set(ids).size).toBe(ids.length)
    })
  })

  describe('generateTEIXML', () => {
    it('generates valid XML from TEIDocument', () => {
      const doc: TEIDocument = {
        metadata: {
          title: 'Generated Document',
          author: 'Test Author',
          date: '2024-01-01'
        },
        facsimileSameAs: 'https://example.com/manifest',
        pages: [{
          id: 'page1',
          n: '1',
          ulx: 0,
          uly: 0,
          lrx: 1000,
          lry: 1500,
          graphic: {
            url: 'https://example.com/image.jpg',
            width: '1000px',
            height: '1500px'
          },
          zones: [{
            id: 'zone1',
            ulx: 100,
            uly: 100,
            lrx: 200,
            lry: 200
          }],
          lines: [{
            id: 'l1',
            corresp: '#zone1',
            n: '1',
            type: 'line',
            text: 'Test line'
          }]
        }]
      }

      const xml = generateTEIXML(doc)
      
      expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>')
      expect(xml).toContain('<title>Generated Document</title>')
      expect(xml).toContain('<author>Test Author</author>')
      expect(xml).toContain('sameAs="https://example.com/manifest"')
      expect(xml).toContain('url="https://example.com/image.jpg"')
      expect(xml).toContain('<zone xml:id="zone1"')
      expect(xml).toContain('<lb corresp="#zone1" n="1" type="line"/>Test line')
    })

    it('preserves surface attributes in correct order', () => {
      const doc: TEIDocument = {
        pages: [{
          id: 'page1',
          n: '1',
          ulx: 0,
          uly: 0,
          lrx: 1000,
          lry: 1500,
          sameAs: 'https://example.com/surface',
          zones: [],
          lines: []
        }]
      }

      const xml = generateTEIXML(doc)
      
      // Check that attributes appear in the correct order
      const surfaceMatch = xml.match(/<surface[^>]+>/)
      expect(surfaceMatch).toBeTruthy()
      const surfaceTag = surfaceMatch![0]
      
      const lrxIndex = surfaceTag.indexOf('lrx=')
      const lryIndex = surfaceTag.indexOf('lry=')
      const sameAsIndex = surfaceTag.indexOf('sameAs=')
      const ulxIndex = surfaceTag.indexOf('ulx=')
      const ulyIndex = surfaceTag.indexOf('uly=')
      
      // Verify order: lrx, lry, sameAs, ulx, uly
      expect(lrxIndex).toBeLessThan(lryIndex)
      expect(lryIndex).toBeLessThan(sameAsIndex)
      expect(sameAsIndex).toBeLessThan(ulxIndex)
      expect(ulxIndex).toBeLessThan(ulyIndex)
    })
  })
  
  describe('Edge cases and complex structures', () => {
    it('handles pb tags with facs attribute', async () => {
      const teiWithFacs = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Test with facs</title>
      </titleStmt>
    </fileDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="1050" lry="1656">
      <graphic url="https://example.com/image.jpg"/>
      <zone xml:id="zone-1-1" ulx="895" uly="59" lrx="931" lry="216"/>
    </surface>
  </facsimile>
  <text>
    <body>
      <p>
        <pb n="1" facs="https://example.com/image.jpg"/>
        <lb n="1.1" type="line" corresp="#zone-1-1"/>Test text after line break
      </p>
    </body>
  </text>
</TEI>`

      const doc = await parseTEIXML(teiWithFacs)
      
      expect(doc.pages).toHaveLength(1)
      expect(doc.pages[0].lines).toHaveLength(1)
      expect(doc.pages[0].lines[0].text).toBe('Test text after line break')
      expect(doc.pages[0].lines[0].corresp).toBe('#zone-1-1')
    })

    it('handles empty corresp attributes', async () => {
      const teiWithEmptyCorresp = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Test empty corresp</title>
      </titleStmt>
    </fileDesc>
  </teiHeader>
  <facsimile>
    <surface>
      <graphic url="https://example.com/image.jpg"/>
    </surface>
  </facsimile>
  <text>
    <body>
      <p>
        <pb n="1"/>
        <lb corresp="" n="1.1" type="line"/>Line with empty corresp
        <lb n="1.2" type="line"/>Line with no corresp attribute
      </p>
    </body>
  </text>
</TEI>`

      const doc = await parseTEIXML(teiWithEmptyCorresp)
      
      expect(doc.pages[0].lines).toHaveLength(2)
      expect(doc.pages[0].lines[0].corresp).toBe('')
      expect(doc.pages[0].lines[0].text).toBe('Line with empty corresp')
      expect(doc.pages[0].lines[1].corresp).toBe('')
      expect(doc.pages[0].lines[1].text).toBe('Line with no corresp attribute')
    })

    it('handles multiple pages', async () => {
      const multiPageTEI = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Multi-page document</title>
      </titleStmt>
    </fileDesc>
  </teiHeader>
  <facsimile>
    <surface xml:id="page1">
      <graphic url="https://example.com/image1.jpg"/>
    </surface>
    <surface xml:id="page2">
      <graphic url="https://example.com/image2.jpg"/>
    </surface>
  </facsimile>
  <text>
    <body>
      <p>
        <pb n="1"/>
        <lb n="1.1" type="line"/>Page 1 Line 1
        <lb n="1.2" type="line"/>Page 1 Line 2
        <pb n="2"/>
        <lb n="2.1" type="line"/>Page 2 Line 1
        <lb n="2.2" type="line"/>Page 2 Line 2
      </p>
    </body>
  </text>
</TEI>`

      const doc = await parseTEIXML(multiPageTEI)
      
      expect(doc.pages).toHaveLength(2)
      expect(doc.pages[0].lines).toHaveLength(2)
      expect(doc.pages[0].lines[0].text).toBe('Page 1 Line 1')
      expect(doc.pages[0].lines[1].text).toBe('Page 1 Line 2')
      expect(doc.pages[1].lines).toHaveLength(2)
      expect(doc.pages[1].lines[0].text).toBe('Page 2 Line 1')
      expect(doc.pages[1].lines[1].text).toBe('Page 2 Line 2')
    })

    it('handles processing instructions', async () => {
      const teiWithPI = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng" type="application/xml" schematypens="http://relaxng.org/ns/structure/1.0"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng" type="application/xml" schematypens="http://purl.oclc.org/dsdl/schematron"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Test with PIs</title>
      </titleStmt>
    </fileDesc>
  </teiHeader>
  <text>
    <body>
      <p>Test content</p>
    </body>
  </text>
</TEI>`

      const doc = await parseTEIXML(teiWithPI)
      
      expect(doc.processingInstructions).toHaveLength(2)
      expect(doc.processingInstructions?.[0]).toContain('xml-model')
      expect(doc.processingInstructions?.[1]).toContain('xml-model')
    })

    it('preserves original header when generating XML', async () => {
      const teiWithComplexHeader = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>Complex Header</title>
        <respStmt>
          <resp>Automated Transcription</resp>
          <name ref="https://example.com">OCR Application</name>
        </respStmt>
      </titleStmt>
      <publicationStmt>
        <p>Converted from IIIF Manifest</p>
      </publicationStmt>
      <sourceDesc>
        <p>https://example.com/manifest.json</p>
      </sourceDesc>
    </fileDesc>
  </teiHeader>
  <text>
    <body>
      <p>Content</p>
    </body>
  </text>
</TEI>`

      const doc = await parseTEIXML(teiWithComplexHeader)
      const generatedXML = generateTEIXML(doc)
      
      expect(generatedXML).toContain('<respStmt>')
      expect(generatedXML).toContain('<resp>Automated Transcription</resp>')
      expect(generatedXML).toContain('<name ref="https://example.com">OCR Application</name>')
      expect(generatedXML).toContain('<sourceDesc>')
    })
  })

  // Guards the cross-repo contract with TEI Scanner: the editor must be able
  // to read the exact TEI/XML that TEIBuilder.swift emits. If either side's
  // format drifts (e.g. <lb> vs <ab>, corresp vs facs), this fails.
  describe('TEI Scanner bundle compatibility', () => {
    // Mirrors the output of TEIScanner's TEIBuilder.build().
    const scannerTEI = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0" xml:lang="en">
  <teiHeader>
    <fileDesc>
      <titleStmt><title>Scan</title></titleStmt>
      <publicationStmt><publisher>—</publisher><date when="2026-05-16"/></publicationStmt>
      <sourceDesc><p>Generated by TEIScanner from OCR of scanned page images.</p></sourceDesc>
    </fileDesc>
  </teiHeader>
  <facsimile>
    <surface xml:id="f1" ulx="0" uly="0" lrx="800" lry="1200">
      <graphic url="images/f1.png" width="800px" height="1200px"/>
      <zone xml:id="f1_l1" ulx="10" uly="20" lrx="110" lry="50"/>
      <zone xml:id="f1_l2" ulx="12" uly="60" lrx="120" lry="92"/>
    </surface>
    <surface xml:id="f2" ulx="0" uly="0" lrx="640" lry="900">
      <graphic url="images/f2.jpg" width="640px" height="900px"/>
      <zone xml:id="f2_l1" ulx="5" uly="5" lrx="205" lry="45"/>
    </surface>
  </facsimile>
  <text>
    <body>
      <p>
        <pb n="1" facs="#f1"/>
        <lb corresp="#f1_l1" n="1" type="line"/>first line
        <lb corresp="#f1_l2" n="2" type="line"/>second line
        <pb n="2" facs="#f2"/>
        <lb corresp="#f2_l1" n="1" type="line"/>page two
      </p>
    </body>
  </text>
</TEI>`

    it('parses pages, graphics and zones from a Scanner bundle', async () => {
      const doc = await parseTEIXML(scannerTEI)
      expect(doc.pages).toHaveLength(2)
      expect(doc.pages[0].graphic?.url).toBe('images/f1.png')
      expect(doc.pages[1].graphic?.url).toBe('images/f2.jpg')
      expect(doc.pages[0].zones.map(z => z.id)).toEqual(['f1_l1', 'f1_l2'])
      expect(doc.pages[1].zones.map(z => z.id)).toEqual(['f2_l1'])
    })

    it('extracts line text and links each line to its zone', async () => {
      const doc = await parseTEIXML(scannerTEI)
      // The bug this guards against: empty lines when the body uses <ab>.
      expect(doc.pages[0].lines.map(l => l.text)).toEqual([
        'first line',
        'second line',
      ])
      expect(doc.pages[1].lines.map(l => l.text)).toEqual(['page two'])
      // corresp must point at the matching zone id.
      expect(doc.pages[0].lines[0].corresp).toBe('#f1_l1')
      expect(doc.pages[0].lines[1].corresp).toBe('#f1_l2')
      expect(doc.pages[1].lines[0].corresp).toBe('#f2_l1')
    })
  })

  describe('character references in line and zone text', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader>
  <text><body><p>
    <pb n="1"/>
    <lb corresp="#z1" n="1" type="line"/>one &lt;surface&gt; per page &amp; &#x4E00;
  </p></body></text>
  <facsimile>
    <surface xml:id="s1" n="1"><zone xml:id="z1" ulx="0" uly="0" lrx="1" lry="1">a &lt; b</zone></surface>
  </facsimile>
</TEI>`

    it('shows the characters, not their escapes', async () => {
      const doc = await parseTEIXML(xml)
      expect(doc.pages[0].lines[0].text).toBe('one <surface> per page & 一')
      expect(doc.pages[0].zones[0].text).toBe('a < b')
    })

    it('escapes them again on save, so the file stays well-formed and round-trips', async () => {
      const doc = await parseTEIXML(xml)
      const out = generateTEIXML(doc)
      expect(out).toContain('one &lt;surface&gt; per page &amp; 一')
      expect(out).toContain('>a &lt; b</zone>')
      const again = await parseTEIXML(out)
      expect(again.pages[0].lines[0].text).toBe('one <surface> per page & 一')
      expect(again.pages[0].zones[0].text).toBe('a < b')
    })

    it('escapes text typed with < and & (e.g. from OCR)', async () => {
      const doc = await parseTEIXML(xml)
      doc.pages[0].lines[0].text = 'x < y && z'
      const again = await parseTEIXML(generateTEIXML(doc))
      expect(again.pages[0].lines[0].text).toBe('x < y && z')
    })
  })
})

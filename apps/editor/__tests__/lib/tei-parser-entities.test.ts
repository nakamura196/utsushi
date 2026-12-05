import { readFileSync } from 'fs'
import { join } from 'path'
import { parseTEIXML, generateTEIXML, decodeXmlEntities } from '@/lib/tei-parser'

const sample = () =>
  readFileSync(join(process.cwd(), 'public/samples/ocr-sample/tei.xml'), 'utf-8')

describe('XML entities in line text', () => {
  it('decodes entity references', () => {
    expect(decodeXmlEntities('a &lt;b&gt; &amp;amp; &quot;&apos; &#x6F22;&#23383;')).toBe(
      'a <b> &amp; "\' 漢字'
    )
  })

  it('shows "<surface>" (not "&lt;surface&gt;") in the English sample', async () => {
    const doc = await parseTEIXML(sample())
    const texts = doc.pages[0].lines.map((l) => l.text)
    expect(texts).toContain('with one <surface> per page image')
    expect(texts.join('\n')).not.toMatch(/&lt;|&gt;/)
  })

  it('round-trips text and attributes that need escaping', async () => {
    const doc = await parseTEIXML(sample())
    doc.pages[0].lines[0].text = 'A & B < C > D'
    doc.pages[0].graphic!.url = 'https://example.org/iiif?a=1&b=2'
    doc.pages[0].zones[0].text = 'x < y'

    const xml = generateTEIXML(doc)
    expect(xml).toContain('&lt;surface&gt;')
    expect(xml).toContain('A &amp; B &lt; C &gt; D')
    expect(xml).toContain('url="https://example.org/iiif?a=1&amp;b=2"')

    const again = await parseTEIXML(xml) // would throw if the XML were malformed
    expect(again.pages[0].lines[0].text).toBe('A & B < C > D')
    expect(again.pages[0].lines[2].text).toBe('with one <surface> per page image')
    expect(again.pages[0].graphic?.url).toBe('https://example.org/iiif?a=1&b=2')
    expect(again.pages[0].zones[0].text).toBe('x < y')
  })
})

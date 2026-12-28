import { lineTypesOf, splitTypePair, typeProblem } from '@/lib/line-types'
import { generateTEIXML, parseTEIXML } from '@/lib/tei-parser'

const xml = (lb: string, category = true) => `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><encodingDesc><classDecl>
<taxonomy xml:id="other"><category><catDesc>type="no": x</catDesc></category></taxonomy>
<taxonomy xml:id="lb-types"><desc>types</desc>${category ? `
<category xml:id="a"><catDesc>type="line": 本文の行</catDesc>
<category xml:id="b"><catDesc>subtype="dharani": 陀羅尼</catDesc></category><category xml:id="b2"><catDesc>subtype="daisen;kakiire": 題簽</catDesc></category></category>
<category xml:id="c"><catDesc>type="contents-author": 目次の著者の行</catDesc></category>` : ''}</taxonomy></classDecl></encodingDesc></teiHeader>
<text><body><p><pb n="1"/>${lb}</p></body></text><facsimile><surface xml:id="s1" n="1"/></facsimile></TEI>`

describe('line types', () => {
  it('reads the list from the header', async () => {
    const doc = await parseTEIXML(xml('<lb n="1" corresp="#z" type="line"/>x'))
    const types = lineTypesOf(doc.originalHeader)
    expect(types).toEqual([
      { type: 'line', label: '本文の行', subtypes: [{ subtype: 'dharani', label: '陀羅尼' }, { subtype: 'daisen;kakiire', label: '題簽' }] },
      { type: 'contents-author', label: '目次の著者の行', subtypes: [] },
    ])
    expect(typeProblem(types, 'line', 'dharani')).toBeNull()
    expect(typeProblem(types, 'line', undefined)).toBeNull()
    expect(typeProblem(types, 'line', 'verse')).toBe('subtype')
    expect(typeProblem(types, 'contents', undefined)).toBe('type')
  })

  it('has nothing to say without a list', async () => {
    const doc = await parseTEIXML(xml('', false))
    expect(lineTypesOf(doc.originalHeader)).toEqual([])
    expect(lineTypesOf(undefined)).toEqual([])
    expect(typeProblem([], 'anything', 'x')).toBeNull()
  })

  it.each([['line／dharani'], ['line / dharani'], ['line/dharani']])('splits %s', (text) => {
    expect(splitTypePair(text)).toEqual({ type: 'line', subtype: 'dharani' })
  })
  it('leaves a single value alone', () => {
    expect(splitTypePair('line')).toBeNull()
    expect(splitTypePair('/x')).toBeNull()
  })

  it('reads the type also when subtype comes first', async () => {
    const doc = await parseTEIXML(xml('<lb subtype="dharani" type="line" corresp="#z" n="1"/>唵'))
    expect(doc.pages[0].lines[0]).toMatchObject({ type: 'line', subtype: 'dharani', text: '唵', n: '1' })
    expect(generateTEIXML(doc)).toContain('type="line" subtype="dharani"/>唵')
  })
})

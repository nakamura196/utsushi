import { parseSvrl, isBlocking } from '@/lib/validation/schematron'

// SVRL as SaxonJS returns it for lb-taxonomy.sch (abridged).
const SVRL = `<svrl:schematron-output xmlns:svrl="http://purl.oclc.org/dsdl/svrl">
  <svrl:fired-rule context="tei:text//tei:lb"/>
  <svrl:failed-assert id="LB-PAIR" role="error" location="/Q{http://www.tei-c.org/ns/1.0}TEI[1]">
    <svrl:text>
      lb n="1": subtype="defitnition" is not allowed for type="onshaku".
    </svrl:text>
  </svrl:failed-assert>
  <svrl:successful-report id="NOTE" role="info" location="/x">
    <svrl:text>just a note</svrl:text>
  </svrl:successful-report>
</svrl:schematron-output>`

describe('parseSvrl', () => {
  it('reads failed asserts and reports with id, role and a tidy message', () => {
    const doc = new DOMParser().parseFromString(SVRL, 'application/xml')
    const issues = parseSvrl(doc)
    expect(issues).toEqual([
      {
        id: 'LB-PAIR',
        role: 'error',
        message: 'lb n="1": subtype="defitnition" is not allowed for type="onshaku".',
        location: '/Q{http://www.tei-c.org/ns/1.0}TEI[1]',
      },
      { id: 'NOTE', role: 'info', message: 'just a note', location: '/x' },
    ])
    expect(issues.map(isBlocking)).toEqual([true, false])
  })

  it('returns nothing for a clean report', () => {
    const doc = new DOMParser().parseFromString(
      '<svrl:schematron-output xmlns:svrl="http://purl.oclc.org/dsdl/svrl"/>',
      'application/xml',
    )
    expect(parseSvrl(doc)).toEqual([])
  })
})

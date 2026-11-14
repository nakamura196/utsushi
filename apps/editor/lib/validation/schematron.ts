// Check a TEI document against a Schematron schema in the browser, before it
// is saved.
//
// The schema (schematron/lb-taxonomy.sch) is compiled ahead of time to a SEF
// file (public/schematron/lb-taxonomy.sef.json, see
// scripts/build-schematron.mjs). SaxonJS runs the SEF and returns SVRL, the
// standard Schematron report; this module reads the failed asserts and
// successful reports out of it.
//
// SaxonJS (about 500 KB) is loaded only on the first save, from
// public/vendor/saxon-js. It is not open source but may be redistributed as
// part of an application (see public/vendor/saxon-js/LICENSE.txt).

export interface ValidationIssue {
  /** Rule id from the schema, e.g. LB-PAIR. */
  id: string
  /** Schematron role: error, warning, info ... (error when not given). */
  role: string
  /** Human-readable message from the schema. */
  message: string
  /** XPath of the node that failed, as SaxonJS reports it. */
  location: string
}

export interface ValidationResult {
  issues: ValidationIssue[]
  /** Time spent in the transformation, in milliseconds. */
  ms: number
}

const SAXON_SRC = '/vendor/saxon-js/SaxonJS2.rt.js'
const SVRL_NS = 'http://purl.oclc.org/dsdl/svrl'
export const DEFAULT_SCHEMA = '/schematron/lb-taxonomy.sef.json'

// Minimal surface of the SaxonJS 2 browser API that is used here.
interface SaxonJSApi {
  transform(
    options: {
      stylesheetLocation: string
      sourceText: string
      destination: 'serialized'
    },
    mode: 'async',
  ): Promise<{ principalResult: string }>
}

declare global {
  interface Window {
    SaxonJS?: SaxonJSApi
  }
}

let saxonLoading: Promise<SaxonJSApi> | null = null

function loadSaxon(): Promise<SaxonJSApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Schematron validation runs only in the browser'))
  }
  if (window.SaxonJS) return Promise.resolve(window.SaxonJS)
  if (!saxonLoading) {
    saxonLoading = new Promise<SaxonJSApi>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = SAXON_SRC
      script.async = true
      script.onload = () =>
        window.SaxonJS ? resolve(window.SaxonJS) : reject(new Error('SaxonJS did not load'))
      script.onerror = () => reject(new Error(`Failed to load ${SAXON_SRC}`))
      document.head.appendChild(script)
    }).catch(err => {
      saxonLoading = null // allow a retry on the next save
      throw err
    })
  }
  return saxonLoading
}

/** Read failed asserts and successful reports from an SVRL document. */
export function parseSvrl(svrl: Document): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const nodes = [
    ...Array.from(svrl.getElementsByTagNameNS(SVRL_NS, 'failed-assert')),
    ...Array.from(svrl.getElementsByTagNameNS(SVRL_NS, 'successful-report')),
  ]
  for (const el of nodes) {
    const text = el.getElementsByTagNameNS(SVRL_NS, 'text')[0]?.textContent ?? ''
    issues.push({
      id: el.getAttribute('id') ?? '',
      role: el.getAttribute('role') || 'error',
      message: text.replace(/\s+/g, ' ').trim(),
      location: el.getAttribute('location') ?? '',
    })
  }
  return issues
}

/** Validate a serialized TEI document. Throws if SaxonJS cannot be loaded. */
export async function validateTEI(
  xml: string,
  schema: string = DEFAULT_SCHEMA,
): Promise<ValidationResult> {
  const saxon = await loadSaxon()
  const t0 = performance.now()
  const result = await saxon.transform(
    { stylesheetLocation: schema, sourceText: xml, destination: 'serialized' },
    'async',
  )
  const ms = performance.now() - t0
  // Take the report as text and parse it here: with destination 'document'
  // the browser build returns a DocumentFragment, not a Document.
  const svrl = new DOMParser().parseFromString(result.principalResult, 'application/xml')
  return { issues: parseSvrl(svrl), ms }
}

/** Errors block a save (unless the user overrides); other roles only inform. */
export function isBlocking(issue: ValidationIssue): boolean {
  return issue.role === 'error' || issue.role === 'fatal'
}

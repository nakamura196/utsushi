// Two demo repositories for the workflow tour (e2e/stage5-tour.spec.ts): one OCR repository (one TEI file per
// book) and one genetic repository (one TEI file per page), both with "assignment": true, several canvases each,
// mixed statuses and assignees. Pure text; no network.

const when = (day: number, h = 9) => `2026-12-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00Z`
const person = (login: string) => `https://github.com/${login}`
// OCR pages: IIIF-style URLs with no info.json behind them (the viewer falls back to the plain image).
const IMG = (book: string, n: number) => `https://img.example.org/iiif/${book}/${n}/full/full/0/default.jpg`
// Genetic pages: plain .jpg URLs.
const PLAIN_IMG = (book: string, page: string) => `https://img.example.org/plain/${book}/${page}.jpg`

// ---- OCR: docs/<book>.xml ----

interface OcrCanvas {
  status?: string
  assignee?: string
}
interface OcrBook {
  name: string
  title: string
  canvases: OcrCanvas[]
  /** Whole-book values written before per-canvas records existed. */
  whole?: { status?: string; assignee?: string }
}

/** A surface id: an XML name, so it cannot start with a digit. */
const idOf = (b: OcrBook, i: number) => `c${b.name.replace(/\W/g, '')}p${i + 1}`

function ocrTei(b: OcrBook): string {
  const changes: string[] = []
  // Per-canvas records: one line per (status, who) group, newest first.
  const groups = new Map<string, { kind: 'status' | 'assignment'; value: string; ids: string[]; day: number }>()
  b.canvases.forEach((c, i) => {
    const id = idOf(b, i)
    if (c.status) {
      const k = `s:${c.status}`
      const g = groups.get(k) ?? { kind: 'status' as const, value: c.status, ids: [], day: 3 + groups.size }
      g.ids.push(`#${id}`)
      groups.set(k, g)
    }
    if (c.assignee) {
      const k = `a:${c.assignee}`
      const g = groups.get(k) ?? { kind: 'assignment' as const, value: c.assignee, ids: [], day: 3 + groups.size }
      g.ids.push(`#${id}`)
      groups.set(k, g)
    }
  })
  for (const g of [...groups.values()].sort((a, c) => c.day - a.day)) {
    changes.push(
      g.kind === 'status'
        ? `      <change type="status" status="${g.value}" when="${when(g.day)}" who="${person('alice')}" target="${g.ids.join(' ')}"/>`
        : `      <change type="assignment" when="${when(g.day)}" who="${person('tester')}" target="${g.ids.join(' ')}"><name ref="${person(g.value)}"/></change>`,
    )
  }
  if (b.whole?.assignee) changes.push(`      <change type="assignment" when="${when(2)}" who="${person('tester')}"><name ref="${person(b.whole.assignee)}"/></change>`)
  if (b.whole?.status) changes.push(`      <change type="status" status="${b.whole.status}" when="${when(2, 8)}" who="${person('alice')}"/>`)
  const statusAttr = b.whole?.status ? ` status="${b.whole.status}"` : ''
  const surfaces = b.canvases
    .map((_, i) => {
      const id = idOf(b, i)
      return `    <surface xml:id="${id}" n="${i + 1}" ulx="0" uly="0" lrx="300" lry="400">
      <graphic url="${IMG(b.name, i + 1)}"/>
      <zone xml:id="${id}z1" ulx="40" uly="60" lrx="260" lry="100"/>
    </surface>`
    })
    .join('\n')
  const body = b.canvases
    .map((_, i) => {
      const id = idOf(b, i)
      return `<pb n="${i + 1}" facs="#${id}"/><p><lb corresp="#${id}z1" n="1" type="line"/>第${i + 1}頁の本文</p>`
    })
    .join('')
  return `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt><title>${b.title}</title></titleStmt>
      <publicationStmt><p/></publicationStmt>
      <sourceDesc><p/></sourceDesc>
    </fileDesc>
    <revisionDesc${statusAttr}>
${changes.join('\n')}
    </revisionDesc>
  </teiHeader>
  <facsimile>
${surfaces}
  </facsimile>
  <text><body>${body}</body></text>
</TEI>
`
}

const OCR_BOOKS: OcrBook[] = [
  {
    name: '001-01',
    title: 'Chronicle of the Eastern Court, vol. 1',
    // Split between two people: alice has the first three pages, bob the rest.
    canvases: [
      { status: 'done', assignee: 'alice' },
      { status: 'done', assignee: 'alice' },
      { status: 'in-progress', assignee: 'alice' },
      { status: 'in-progress', assignee: 'bob' },
      { status: 'todo', assignee: 'bob' },
      { status: 'todo', assignee: 'bob' },
    ],
  },
  { name: '002-01', title: 'Records of Rites, vol. 2', canvases: [{}, {}, {}, {}] },
  {
    name: '003-01',
    title: 'Poems of the Tang, selected',
    canvases: [{}, {}, {}, {}, {}],
    whole: { status: 'done', assignee: 'alice' },
  },
]

export const OCR_REPO = { owner: 'toyo-demo', repo: 'books-tei' }

function ocrIndexEntry(b: OcrBook) {
  const counts: Record<string, number> = {}
  let unset = 0
  const names = new Set<string>()
  let unassigned = 0
  const hasCanvasValues = b.canvases.some((c) => c.status || c.assignee)
  for (const c of b.canvases) {
    const st = c.status ?? b.whole?.status
    if (st) counts[st] = (counts[st] ?? 0) + 1
    else unset++
    const a = c.assignee ?? b.whole?.assignee
    if (a) names.add(a)
    else unassigned++
  }
  const entry: Record<string, unknown> = { file: `docs/${b.name}.xml`, title: b.title, pages: b.canvases.length }
  if (b.whole?.status) entry.status = b.whole.status
  if (b.whole?.status) {
    entry.statusBy = 'alice'
    entry.statusAt = when(2, 8)
  } else if (hasCanvasValues) {
    entry.statusBy = 'alice'
    entry.statusAt = when(4)
  }
  if (hasCanvasValues) {
    entry.statusCounts = counts
    if (unset) entry.statusUnset = unset
    if (names.size === 1 && unassigned === 0) entry.assignee = [...names][0]
    else if (names.size > 0) entry.assignees = [...names].sort()
  } else if (b.whole?.assignee) {
    entry.assignee = b.whole.assignee
  }
  return entry
}

export function ocrRepoFiles(): Record<string, string> {
  const files: Record<string, string> = {
    '.tei-editor.json': JSON.stringify({ mode: 'ocr', assignment: true, books: { layout: 'file-per-book', dir: 'docs', index: 'books-index.json' } }),
  }
  const lines = OCR_BOOKS.map((b) => `    ${JSON.stringify(b.name)}: ${JSON.stringify(ocrIndexEntry(b))}`)
  files['books-index.json'] = `{\n  "version": 2,\n  "books": {\n${lines.join(',\n')}\n  }\n}\n`
  for (const b of OCR_BOOKS) files[`docs/${b.name}.xml`] = ocrTei(b)
  return files
}

// ---- genetic: <book>/book.json and <book>/<page>.xml ----

export const GENETIC_REPO = { owner: 'demo', repo: 'rousseau' }

interface GeticPage {
  name: string
  status?: string
  assignee?: string
}

function geneticPageTei(book: string, p: GeticPage, i: number): string {
  const changes: string[] = []
  if (p.assignee) changes.push(`      <change type="assignment" when="${when(5 + i % 3)}" who="${person('tester')}"><name ref="${person(p.assignee)}"/></change>`)
  if (p.status) changes.push(`      <change type="status" status="${p.status}" when="${when(4 + i % 3)}" who="${person(p.assignee ?? 'alice')}"/>`)
  changes.push(`      <change type="created" when="${when(1)}"/>`)
  return `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>${book}, ${p.name}</title>
      </titleStmt>
      <publicationStmt>
        <authority>GE Editor</authority>
        <idno type="ge-editor">${book}/${p.name}</idno>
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
    </encodingDesc>
    <revisionDesc${p.status ? ` status="${p.status}"` : ''}>
${changes.join('\n')}
    </revisionDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="300" lry="400">
      <graphic url="${PLAIN_IMG(book, p.name)}"/>
    </surface>
  </facsimile>
</TEI>
`
}

const GENETIC_BOOKS: { name: string; title: string; pages: GeticPage[] }[] = [
  {
    name: 'ms225',
    title: 'Ms. fr. 225',
    pages: [
      { name: 'f001r', status: 'done', assignee: 'alice' },
      { name: 'f001v', status: 'done', assignee: 'alice' },
      { name: 'f002r', status: 'in-progress', assignee: 'bob' },
      { name: 'f002v', status: 'in-progress', assignee: 'bob' },
      { name: 'f003r' },
    ],
  },
  { name: 'ms226', title: 'Ms. fr. 226', pages: [{ name: 'f001r' }, { name: 'f001v' }, { name: 'f002r' }] },
]

export function geneticRepoFiles(): Record<string, string> {
  const files: Record<string, string> = {
    '.tei-editor.json': JSON.stringify({ mode: 'genetic', profile: 'ge-v2', assignment: true }),
  }
  for (const b of GENETIC_BOOKS) {
    files[`${b.name}/book.json`] = `${JSON.stringify({ title: b.title, holder: 'Demo Library', shelfmark: b.title, pages: b.pages.map((p) => p.name) }, null, 2)}\n`
    b.pages.forEach((p, i) => {
      files[`${b.name}/${p.name}.xml`] = geneticPageTei(b.name, p, i)
    })
  }
  return files
}

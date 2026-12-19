import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DOC_FILES, UNPARSED_PATHS, commonTopics, documentedModes, modeTopics, parseDocPath, routeOf, splitTables, titleOf } from '@/lib/docs'
import { MODE_CATALOG } from '@/lib/editor-modes-catalog'

describe('documentation files', () => {
  it('every picture and video shown in a page exists under public/', () => {
    for (const f of DOC_FILES) {
      for (const m of f.content.matchAll(/!\[[^\]]*\]\((\/[^)\s]+)\)/g)) {
        expect(existsSync(join(process.cwd(), 'public', m[1])), `${f.group}/${f.slug}.${f.locale}: ${m[1]}`).toBe(true)
      }
    }
  })

  it('every file name follows the pattern', () => {
    expect(UNPARSED_PATHS).toEqual([])
  })

  it('every mode in the catalog has 01-using in both languages', () => {
    for (const mode of MODE_CATALOG) {
      for (const locale of ['ja', 'en'] as const) {
        const using = DOC_FILES.find((f) => f.mode === mode.id && f.order === 1 && f.slug === 'using' && f.locale === locale)
        expect(using, `${mode.id} ${locale} 01-using`).toBeDefined()
      }
    }
  })

  it('every file has its counterpart in the other language', () => {
    const key = (f: { group: string; order: number; slug: string }) => `${f.group}/${f.order}-${f.slug}`
    const ja = new Set(DOC_FILES.filter((f) => f.locale === 'ja').map(key))
    const en = new Set(DOC_FILES.filter((f) => f.locale === 'en').map(key))
    expect([...ja].filter((k) => !en.has(k))).toEqual([])
    expect([...en].filter((k) => !ja.has(k))).toEqual([])
  })

  it('every file starts with a title and every document folder is a mode in the catalog', () => {
    const ids = MODE_CATALOG.map((m) => m.id)
    for (const f of DOC_FILES) {
      expect(f.title, `${f.group}/${f.slug}.${f.locale}`).not.toBe(f.slug)
      if (f.mode) expect(ids).toContain(f.mode)
    }
  })

  it('lists topics in file order, in the requested language', () => {
    expect(commonTopics('en').map((t) => t.slug)).toEqual(['getting-started', 'github', 'image-viewer', 'repository-config'])
    expect(modeTopics('ocr', 'ja').map((t) => t.slug)).toEqual(['using', 'data-format', 'tonggu-ocr', 'new-screen'])
    expect(modeTopics('ocr', 'ja')[0].locale).toBe('ja')
    expect(documentedModes()).toEqual(MODE_CATALOG.map((m) => m.id))
  })

  it('links between documentation pages point to pages that exist', () => {
    const pages = new Set<string>(['/docs'])
    for (const t of commonTopics('en')) pages.add(`/docs/${t.slug}`)
    for (const id of documentedModes()) {
      pages.add(`/docs/modes/${id}`)
      for (const t of modeTopics(id, 'en')) pages.add(`/docs/modes/${id}/${t.slug}`)
    }
    for (const f of DOC_FILES) {
      for (const m of f.content.matchAll(/\]\((\/docs[^)#\s]*)\)/g)) {
        expect(pages.has(m[1]), `${f.group}/${f.slug}.${f.locale} links to ${m[1]}`).toBe(true)
      }
    }
  })
})

describe('parsing', () => {
  it('reads the group, order, slug and language from a path', () => {
    expect(parseDocPath('/content/docs/modes/genetic/02-data-format.en.md', '# TEI\n')).toMatchObject({
      group: 'modes/genetic',
      mode: 'genetic',
      order: 2,
      slug: 'data-format',
      locale: 'en',
      title: 'TEI',
    })
    expect(parseDocPath('/content/docs/common/01-github.ja.md')).toMatchObject({ group: 'common', mode: undefined })
    expect(parseDocPath('/content/docs/common/github.ja.md')).toBeNull()
  })

  it('ignores a # line inside a code block when looking for the title', () => {
    expect(titleOf('```\n# not a title\n```\n\n# Real\n', 'x')).toBe('Real')
  })

  it('maps the part of the path after /docs to a page', () => {
    expect(routeOf('')).toEqual({ kind: 'home' })
    expect(routeOf('github')).toEqual({ kind: 'topic', slug: 'github' })
    expect(routeOf('modes/ocr')).toEqual({ kind: 'mode', mode: 'ocr' })
    expect(routeOf('modes/ocr/using')).toEqual({ kind: 'modeTopic', mode: 'ocr', slug: 'using' })
    expect(routeOf('modes/ocr/using/x')).toEqual({ kind: 'notFound' })
    expect(routeOf('a/b')).toEqual({ kind: 'notFound' })
  })
})

describe('tables', () => {
  it('takes a table out of the text around it, and leaves code blocks alone', () => {
    const md = 'Before\n\n| A | B |\n| --- | --- |\n| `x` | 1 |\n| y | |\n\nAfter\n\n```\n| a |\n| --- |\n```'
    expect(splitTables(md)).toEqual([
      { kind: 'text', text: 'Before\n' },
      { kind: 'table', head: ['A', 'B'], rows: [['`x`', '1'], ['y', '']] },
      { kind: 'text', text: '\nAfter\n\n```\n| a |\n| --- |\n```' },
    ])
  })

  it('every table in the documentation has the same number of cells in each row, and only code as markup', () => {
    for (const f of DOC_FILES) {
      for (const b of splitTables(f.content)) {
        if (b.kind !== 'table') continue
        for (const r of b.rows) expect(r.length, `${f.group}/${f.slug}.${f.locale}: ${r.join(' | ')}`).toBe(b.head.length)
        for (const c of [b.head, ...b.rows].flat()) expect(c.replace(/`[^`]+`/g, ''), f.slug).not.toMatch(/\]\(|\*\*/)
      }
    }
  })
})

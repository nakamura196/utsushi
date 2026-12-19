// The documentation: Markdown files under content/docs/, found by a glob, so that adding a topic is adding a
// file and adding a mode's docs is adding a folder. There is no list to keep in sync.
//
//   content/docs/common/<NN>-<topic>.<locale>.md          → /docs/<topic>
//   content/docs/modes/<mode>/<NN>-<topic>.<locale>.md    → /docs/modes/<mode>/<topic>
//
// `NN` gives the order and is not part of the URL. The first `# ` heading is the page title.
// A test (__tests__/lib/docs.test.ts) checks that every mode in the catalog has `01-using` in both
// languages and that every file has its counterpart in the other language.

import { MODE_CATALOG } from '@/lib/editor-modes-catalog'

export const DOC_LOCALES = ['ja', 'en'] as const
export type DocLocale = (typeof DOC_LOCALES)[number]

export interface DocFile {
  /** `common`, or `modes/<id>`. */
  group: string
  /** Mode id for a mode topic. */
  mode?: string
  /** URL part, e.g. `data-format`. */
  slug: string
  /** Sort key from the file name, e.g. 2 for `02-data-format`. */
  order: number
  locale: DocLocale
  /** The whole Markdown file. */
  content: string
  /** The first `# ` heading. */
  title: string
}

const FILE_RE = /\/content\/docs\/(common|modes\/([a-z0-9-]+))\/(\d+)-([a-z0-9-]+)\.(ja|en)\.md$/

/** The first level-1 heading (outside code blocks); falls back to the slug. */
export function titleOf(content: string, fallback: string): string {
  let inFence = false
  for (const line of content.split('\n')) {
    if (line.startsWith('```')) inFence = !inFence
    else if (!inFence) {
      const m = line.match(/^#\s+(.+?)\s*$/)
      if (m) return m[1]
    }
  }
  return fallback
}

/** Parse a file path under content/docs; null when the name does not follow the pattern. */
export function parseDocPath(path: string, content = ''): DocFile | null {
  const m = FILE_RE.exec(path)
  if (!m) return null
  const [, group, mode, order, slug, locale] = m
  return {
    group,
    mode,
    slug,
    order: Number(order),
    locale: locale as DocLocale,
    content,
    title: titleOf(content, slug),
  }
}

const RAW = import.meta.glob('/content/docs/**/*.md', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>

/** Paths that do not follow the naming pattern (the test requires none). */
export const UNPARSED_PATHS: string[] = []

export const DOC_FILES: DocFile[] = Object.entries(RAW)
  .flatMap(([path, content]) => {
    const file = parseDocPath(path, content)
    if (!file) UNPARSED_PATHS.push(path)
    return file ? [file] : []
  })
  .sort((a, b) => a.group.localeCompare(b.group) || a.order - b.order || a.slug.localeCompare(b.slug))

export interface DocTopic {
  slug: string
  order: number
  title: string
  content: string
  /** The language of the text: `en` when the requested language has no file (the test forbids this). */
  locale: DocLocale
}

/** Topics of a group in order. Falls back to English for a topic missing in the requested language. */
function topicsOf(group: string, locale: DocLocale): DocTopic[] {
  const bySlug = new Map<string, DocTopic>()
  for (const f of DOC_FILES) {
    if (f.group !== group) continue
    if (f.locale !== locale && (f.locale !== 'en' || bySlug.has(f.slug))) continue
    bySlug.set(f.slug, { slug: f.slug, order: f.order, title: f.title, content: f.content, locale: f.locale })
  }
  return [...bySlug.values()].sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug))
}

export function commonTopics(locale: DocLocale): DocTopic[] {
  return topicsOf('common', locale)
}

export function modeTopics(mode: string, locale: DocLocale): DocTopic[] {
  return topicsOf(`modes/${mode}`, locale)
}

/** Ids of the modes that have documentation, in the order of the catalog (others last, by name). */
export function documentedModes(): string[] {
  const ids = new Set<string>()
  for (const f of DOC_FILES) if (f.mode) ids.add(f.mode)
  const catalog = MODE_CATALOG.map((m) => m.id)
  return [...catalog.filter((id) => ids.has(id)), ...[...ids].filter((id) => !catalog.includes(id)).sort()]
}

export const docsPath = {
  home: '/docs',
  topic: (slug: string) => `/docs/${slug}`,
  mode: (mode: string) => `/docs/modes/${mode}`,
  modeTopic: (mode: string, slug: string) => `/docs/modes/${mode}/${slug}`,
}

export type DocsRoute =
  | { kind: 'home' }
  | { kind: 'topic'; slug: string }
  | { kind: 'mode'; mode: string }
  | { kind: 'modeTopic'; mode: string; slug: string }
  | { kind: 'notFound' }

/** The part of the path after `/docs/` (a splat) → what to show. */
export function routeOf(splat: string): DocsRoute {
  const parts = splat.split('/').filter(Boolean)
  if (parts.length === 0) return { kind: 'home' }
  if (parts[0] === 'modes') {
    if (parts.length === 2) return { kind: 'mode', mode: parts[1] }
    if (parts.length === 3) return { kind: 'modeTopic', mode: parts[1], slug: parts[2] }
    return { kind: 'notFound' }
  }
  return parts.length === 1 ? { kind: 'topic', slug: parts[0] } : { kind: 'notFound' }
}

export type DocBlock = { kind: 'text'; text: string } | { kind: 'table'; head: string[]; rows: string[][] }

const cellsOf = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())

/**
 * Take the tables (`| a | b |` lines with a `| --- | --- |` line second) out of a Markdown text: the shared
 * Markdown component has no tables. Code blocks are left alone. A cell cannot contain `|`.
 */
export function splitTables(content: string): DocBlock[] {
  const lines = content.split('\n')
  const blocks: DocBlock[] = []
  let text: string[] = []
  let inFence = false
  const isRow = (l: string | undefined) => !!l && /^\|.*\|\s*$/.test(l)
  const flush = () => {
    if (text.join('\n').trim()) blocks.push({ kind: 'text', text: text.join('\n') })
    text = []
  }
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('```')) inFence = !inFence
    if (!inFence && isRow(lines[i]) && /^\|(\s*:?-+:?\s*\|)+\s*$/.test(lines[i + 1] ?? '')) {
      flush()
      const head = cellsOf(lines[i])
      const rows: string[][] = []
      for (i += 2; isRow(lines[i]); i++) rows.push(cellsOf(lines[i]))
      i--
      blocks.push({ kind: 'table', head, rows })
    } else text.push(lines[i])
  }
  flush()
  return blocks
}

// Re-reading many pages of a book in one go: which pages, and what to tell the
// user about each reading. Pure, so it can be tested without the dialog.

import type { TEIPage } from '@tei-iiif-editor/shared-types'
import type { OcrResult } from './types'

/** Page numbers (from 1) out of "1-10, 15", in order and without repeats. Null
 *  when it cannot be read or names a page the book does not have. */
export function parsePages(spec: string, total: number): number[] | null {
  const pages = new Set<number>()
  const parts = spec.normalize('NFKC').replace(/\s*[-–〜~]\s*/g, '-').split(/[,、\s]+/).filter(Boolean)
  for (const part of parts) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part)
    if (!m) return null
    const from = Number(m[1])
    const to = m[2] ? Number(m[2]) : from
    if (from < 1 || to > total || from > to) return null
    for (let i = from; i <= to; i++) pages.add(i)
  }
  return pages.size ? [...pages].sort((a, b) => a - b) : null
}

/** The shortest "1-3, 7" for a sorted list of page numbers. */
export function formatPages(pages: number[]): string {
  const runs: [number, number][] = []
  for (const p of pages) {
    const last = runs[runs.length - 1]
    if (last && last[1] === p - 1) last[1] = p
    else runs.push([p, p])
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ')
}

/** Pages whose present text has `needle` in it, across line breaks. */
export function pagesWithText(pages: TEIPage[], needle: string): number[] {
  const wanted = needle.trim()
  if (!wanted) return []
  return pages.flatMap((p, i) => (p.lines.map((l) => l.text).join('').includes(wanted) ? [i + 1] : []))
}

export type PageNote =
  | { key: 'empty' | 'broken' }
  | { key: 'missed'; lines: string[] }
  | { key: 'unplaced'; count: number }
  | { key: 'length'; before: number; after: number }

const chars = (texts: string[]) => texts.join('').replace(/\s/g, '').length

/** Judge a reading against what the page had. `usable` is false when the old
 *  text should stay: nothing was read, or the engine says it broke down. */
export function judgeReading(page: TEIPage, result: OcrResult): { usable: boolean; notes: PageNote[] } {
  const texts = result.detections.map((d) => d.text.trim()).filter(Boolean)
  if (!texts.length) return { usable: false, notes: [{ key: 'empty' }] }
  const problems = result.check?.problems ?? []
  if (problems.includes('runaway') || problems.includes('repeat')) {
    return { usable: false, notes: [{ key: 'broken' }] }
  }
  const notes: PageNote[] = []
  const missed = result.missed ?? []
  if (missed.length) notes.push({ key: 'missed', lines: missed })
  const unplaced = result.detections.filter((d) => !d.box).length
  if (unplaced) notes.push({ key: 'unplaced', count: unplaced })
  // Characters, not lines: engines cut interlinear notes into lines differently.
  const before = chars(page.lines.map((l) => l.text))
  const after = chars(texts)
  if (before >= 20 && (after < before * 0.8 || after > before * 1.25)) {
    notes.push({ key: 'length', before, after })
  }
  return { usable: true, notes }
}

/** A line "skipped" on this many pages of a run is not text of the page but the
 *  holder's label or the like, which is in every photograph. */
const FURNITURE_PAGES = 3

/** Drop such lines from the notes of a run, so that pages with nothing else to
 *  check do not fill the list. */
export function withoutFurniture<T extends { notes: PageNote[] }>(outcomes: T[]): T[] {
  const seen = new Map<string, number>()
  for (const o of outcomes) {
    for (const n of o.notes) {
      if (n.key === 'missed') for (const l of new Set(n.lines)) seen.set(l, (seen.get(l) ?? 0) + 1)
    }
  }
  return outcomes.map((o) => ({
    ...o,
    notes: o.notes.flatMap((n): PageNote[] => {
      if (n.key !== 'missed') return [n]
      const lines = n.lines.filter((l) => (seen.get(l) ?? 0) < FURNITURE_PAGES)
      return lines.length ? [{ ...n, lines }] : []
    }),
  }))
}

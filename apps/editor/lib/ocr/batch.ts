// Re-reading many pages of a book in one go: which pages, and what to tell the
// user about each reading. Pure, so it can be tested without the dialog.

import type { TEILine, TEIPage } from '@tei-iiif-editor/shared-types'
import { isLoop } from './loop'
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
  | { key: 'empty' | 'broken' | 'stoppedEarly' | 'blank' }
  | { key: 'missed'; lines: string[] }
  | { key: 'lost'; lines: string[]; zoneIds: string[] }
  | { key: 'unplaced' | 'unframed'; count: number }
  | { key: 'length'; before: number; after: number }

const chars = (texts: string[]) => texts.join('').replace(/\s/g, '').length

/** In East Asian characters. Shorter lines are glosses and titles, which engines cut
 *  in different places. */
const LONG_LINE = 8
/** A letter of an alphabet says less than a character does: 20 letters, a few words,
 *  make a long line. Marks, digits and rulers count for nothing. */
const LETTER = LONG_LINE / 20
const weight = (text: string) => {
  const letters = (text.match(/\p{L}/gu) ?? []).length
  const characters = (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu) ?? []).length
  return characters + (letters - characters) * LETTER
}
/** A line of which less than this share is found in its place was not read. Measured
 *  on 12 pages: skipped lines had 0.05 or less, misread ones 0.5 or more. */
const FOUND_SHARE = 0.3

const squeeze = (text: string) => text.replace(/\s/g, '')

/** For each character of `a`, the place in `b` that a longest common subsequence
 *  matches it with, or -1. */
function align(a: string[], b: string[]): number[] {
  const w = b.length + 1
  const best = new Uint16Array((a.length + 1) * w)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      best[i * w + j] =
        a[i] === b[j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1])
    }
  }
  const places = a.map(() => -1)
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) places[i++] = j++
    else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++
    else j++
  }
  return places
}

const isLost = (text: string, found: number) =>
  weight(text) >= LONG_LINE && found < [...text].length * FOUND_SHARE

/** The page's long lines that the reading does not have: replacing the page would
 *  delete them. Compared with the present text, so it works for every engine, and in
 *  reading order, because a sutra repeats its phrases within a page. */
export function lostLines(page: TEIPage, texts: string[]): TEILine[] {
  const places = align([...squeeze(page.lines.map((l) => l.text).join(''))], [...squeeze(texts.join(''))])
  let at = 0
  return page.lines.filter((l) => {
    const text = squeeze(l.text)
    return isLost(text, places.slice(at, (at += [...text].length)).filter((p) => p >= 0).length)
  })
}

export interface ComparedLine {
  /** Its place among the lines of the page, or among the lines read. */
  index: number
  /** The text cut where it starts or stops being the same as the other side. */
  parts: { text: string; same: boolean }[]
  corresp?: string
}
/** Lines of the page beside the lines read in their place. Either side can be empty,
 *  or hold several lines where the engine cut them differently. */
export interface ComparedRow {
  now: ComparedLine[]
  reading: ComparedLine[]
  lost: boolean
}

const cut = (chars: string[], same: boolean[]) => {
  const parts: ComparedLine['parts'] = []
  chars.forEach((c, i) => {
    const last = parts[parts.length - 1]
    if (last && last.same === same[i]) last.text += c
    else parts.push({ text: c, same: same[i] })
  })
  return parts
}

/** The parts with the spaces of `text` put back. They are not compared, but a space
 *  between verses is part of what the user is choosing. */
const withSpaces = (parts: ComparedLine['parts'], text: string) => {
  const chars = [...text.trim()]
  let at = 0
  return parts.map((p) => {
    let out = ''
    for (let left = [...p.text].length; left > 0; at++) {
      out += chars[at]
      if (!/\s/.test(chars[at])) left--
    }
    return { ...p, text: out }
  })
}

export function compareLines(page: TEIPage, texts: string[]): ComparedRow[] {
  const now = page.lines
    .map((l, index) => ({ index, chars: [...squeeze(l.text)], corresp: l.corresp }))
    .filter((l) => l.chars.length)
  const readAt = texts.flatMap((x, index) => (squeeze(x) ? [index] : []))
  const reading = readAt.map((index) => [...squeeze(texts[index])])
  const places = align(now.flatMap((l) => l.chars), reading.flat())
  const lineAt = reading.flatMap((c, n) => c.map(() => n))
  const sameInReading = lineAt.map(() => false)

  // How many characters each pair of lines shares.
  const shared = now.map(() => new Map<number, number>())
  let at = 0
  const nowLines = now.map(({ index, chars, corresp }, o) => {
    const own = places.slice(at, (at += chars.length))
    for (const p of own) {
      if (p < 0) continue
      sameInReading[p] = true
      shared[o].set(lineAt[p], (shared[o].get(lineAt[p]) ?? 0) + 1)
    }
    const found = own.filter((p) => p >= 0).length
    return { line: { index, parts: withSpaces(cut(chars, own.map((p) => p >= 0)), page.lines[index].text), corresp }, lost: isLost(chars.join(''), found) }
  })
  at = 0
  const readLines = reading.map((c, n) => ({ index: readAt[n], parts: withSpaces(cut(c, sameInReading.slice(at, (at += c.length))), texts[readAt[n]]) }))

  // A line belongs with the one it shares most with. A lost line belongs with none.
  const enough = (o: number, n: number, count: number) =>
    !nowLines[o].lost && count * 3 >= Math.min(now[o].chars.length, reading[n].length)
  const linked = new Set<string>()
  const bestNow = reading.map(() => ({ o: -1, count: 0 }))
  shared.forEach((m, o) => {
    let best = { n: -1, count: 0 }
    for (const [n, count] of m) {
      if (count > best.count) best = { n, count }
      if (count > bestNow[n].count) bestNow[n] = { o, count }
    }
    if (best.n >= 0 && enough(o, best.n, best.count)) linked.add(`${o} ${best.n}`)
  })
  bestNow.forEach(({ o, count }, n) => {
    if (o >= 0 && enough(o, n, count)) linked.add(`${o} ${n}`)
  })

  // Both sides are in reading order, so the links never cross: walk down them together.
  const rows: ComparedRow[] = []
  const hasLink = (o: number) => reading.some((_, n) => linked.has(`${o} ${n}`))
  const linkedFrom = (o: number, n: number) => range(o, now.length).some((k) => linked.has(`${k} ${n}`))
  let o = 0
  let n = 0
  while (o < now.length || n < reading.length) {
    if (o < now.length && !hasLink(o)) {
      rows.push({ now: [nowLines[o].line], reading: [], lost: nowLines[o].lost })
      o++
    } else if (n < reading.length && !linkedFrom(o, n)) {
      // Linked to nothing, or only to a line already passed: a line read between two
      // pieces of one line of the page ends its row, and the second piece comes here.
      rows.push({ now: [], reading: [readLines[n]], lost: false })
      n++
    } else {
      const row: ComparedRow = { now: [], reading: [], lost: false }
      const [o0, n0] = [o, n]
      for (let grew = true; grew; ) {
        grew = false
        while (o < now.length && (o === o0 || range(n0, n).some((k) => linked.has(`${o} ${k}`)))) {
          row.now.push(nowLines[o++].line)
          grew = true
        }
        while (n < reading.length && range(o0, o).some((k) => linked.has(`${k} ${n}`))) {
          row.reading.push(readLines[n++])
          grew = true
        }
      }
      rows.push(row)
    }
  }
  return rows
}

/** A line of the page as it will be: one it has now, or one that was read. */
export interface PickedLine {
  from: 'page' | 'reading'
  index: number
}

/** The lines of the page when the present text stays in the `kept` rows and the
 *  reading takes its place in the others. The comparison leaves out lines without
 *  text (a region not transcribed yet); they go with the line before them. */
export function pickLines(
  rows: ComparedRow[],
  kept: ReadonlySet<number>,
  lineCount: number,
  readCount: number,
): PickedLine[] {
  const end = (side: 'now' | 'reading', row: number, count: number) =>
    rows.slice(row + 1).find((r) => r[side].length)?.[side][0].index ?? count
  let nowAt = 0
  let readAt = 0
  return rows.flatMap((row, i) => {
    const nowEnd = row.now.length ? end('now', i, lineCount) : nowAt
    const readEnd = row.reading.length ? end('reading', i, readCount) : readAt
    const picked: PickedLine[] = kept.has(i)
      ? range(nowAt, nowEnd).map((index) => ({ from: 'page', index }))
      : range(readAt, readEnd).map((index) => ({ from: 'reading', index }))
    nowAt = nowEnd
    readAt = readEnd
    return picked
  })
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i)

/** Whether two readings are of the same line. */
const sameLine = (a: string, b: string) =>
  align([...a], [...b]).filter((p) => p >= 0).length >= Math.max([...a].length, [...b].length) / 2

/** Above this share of lines without a position, replacing the page would throw away
 *  its regions. In a book of 67 pages two had 52 % and 100 %, all others under 10 %. */
const UNPLACED_SHARE = 0.2

/** A page without text is a blank leaf (a cover, an endpaper) only where such pages are
 *  the exception. In a book that has not been transcribed yet it is simply still to do. */
const BLANK_SHARE = 0.2

const hasText = (page: TEIPage) => page.lines.some((l) => l.text.trim())
const isBlankLeaf = (page: TEIPage, book: TEIPage[]) =>
  !hasText(page) && book.filter((p) => !hasText(p)).length <= book.length * BLANK_SHARE

/** Judge a reading against what the page had and, given the `book`, its other pages. `usable` is false when the old
 *  text should stay: nothing was read, or the engine says it broke down. A `lost`
 *  note means that replacing the page would delete text; the user has to ask for it. */
export function judgeReading(page: TEIPage, result: OcrResult, book: TEIPage[] = [page]): { usable: boolean; notes: PageNote[] } {
  const texts = result.detections.map((d) => d.text.trim()).filter(Boolean)
  if (!texts.length) return { usable: false, notes: [{ key: 'empty' }] }
  const problems = result.check?.problems ?? []
  if (problems.includes('runaway') || problems.includes('repeat') || isLoop(texts.join(''))) {
    return { usable: false, notes: [{ key: 'broken' }] }
  }
  const notes: PageNote[] = isBlankLeaf(page, book) ? [{ key: 'blank' }] : []
  const lost = lostLines(page, texts)
  if (lost.length) {
    notes.push({
      key: 'lost',
      lines: lost.map((l) => squeeze(l.text)),
      zoneIds: lost.flatMap((l) => (l.corresp ? [l.corresp.replace(/^#/, '')] : [])),
    })
  }
  if (problems.includes('stopped_early')) notes.push({ key: 'stoppedEarly' })
  const missed = (result.missed ?? []).filter((m) => !lost.some((l) => sameLine(squeeze(l.text), squeeze(m))))
  if (missed.length) notes.push({ key: 'missed', lines: missed })
  const unplaced = result.detections.filter((d) => !d.box).length
  if (unplaced) {
    const losesFrames = page.lines.some((l) => l.corresp) && unplaced > result.detections.length * UNPLACED_SHARE
    notes.push({ key: losesFrames ? 'unframed' : 'unplaced', count: unplaced })
  }
  // Characters, not lines: engines cut interlinear notes into lines differently.
  const before = chars(page.lines.map((l) => l.text))
  const after = chars(texts)
  if (before >= 20 && (after < before * 0.8 || after > before * 1.25)) {
    notes.push({ key: 'length', before, after })
  }
  return { usable: true, notes }
}

/** Whether replacing the page would probably do harm, so that the user has to ask for
 *  it: long lines are gone, the engine gave up part-way, much less was read, the regions
 *  would go, or the page is a blank leaf, where whatever was read is mostly noise. */
export const needsConsent = (notes: PageNote[]) =>
  notes.some(
    (n) =>
      ['lost', 'stoppedEarly', 'unframed', 'blank'].includes(n.key) || (n.key === 'length' && n.after < n.before),
  )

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

// Baselines, line membership and typeset layout helpers (docs/plans/genetic-baselines.md).
// Every edit function returns a new GePage and leaves the given one untouched.

import { shapeBounds, type GeLine, type GeLineWord, type GePage, type GeSign } from '@/lib/ge-profile'

export const DEFAULT_TYPESET_FONT_SIZE = 40
export const TYPESET_FONT_FAMILY = 'Georgia, "Times New Roman", "Liberation Serif", serif'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Find a sign by xml:id across all layers. */
export function signById(page: GePage, signId: string): GeSign | undefined {
  for (const l of page.layers) {
    const s = l.signs.find((x) => x.id === signId)
    if (s) return s
  }
  return undefined
}

/** The line that holds a sign, or undefined. */
export function lineOfSign(page: GePage, signId: string): GeLine | undefined {
  return (page.lines ?? []).find((ln) => ln.words.some((w) => w.signId === signId))
}

/** Average y coordinate of a baseline (exact y for a horizontal baseline). */
export function lineBaselineY(line: GeLine): number {
  if (line.baseline.length === 0) return 0
  return line.baseline.reduce((sum, [, y]) => sum + y, 0) / line.baseline.length
}

/**
 * Default typeset font size (image px) when the page does not set one:
 * ~78% of the median box height of non-label signs, clamped to 14..200px,
 * falling back to DEFAULT_TYPESET_FONT_SIZE (40px) when the page has no words.
 */
export function defaultTypesetFontSize(page: GePage): number {
  const heights: number[] = []
  for (const l of page.layers) {
    for (const s of l.signs) {
      if (s.isLabel) continue
      const h = shapeBounds(s.shape).h
      if (h > 1) heights.push(h)
    }
  }
  if (heights.length === 0) return DEFAULT_TYPESET_FONT_SIZE
  heights.sort((a, b) => a - b)
  const med = heights[Math.floor(heights.length / 2)]
  return Math.round(clamp(med * 0.78, 14, 200))
}

/** Effective typeset font size (image px) for a word: word -> line -> page -> auto default. */
export function effectiveFontSize(page: GePage, line: GeLine, word: GeLineWord): number {
  return word.fontSize ?? line.fontSize ?? page.typesetFontSize ?? defaultTypesetFontSize(page)
}

export interface ProposedLine {
  baseline: [[number, number], [number, number]]
  wordSignIds: string[]
}

/**
 * Group unassigned, visible, non-label signs into candidate horizontal baselines
 * by the bottom edge of their boxes, keeping interlinear replacements (horizontally
 * overlapping signs at a different y) on separate lines. Nothing is written to the
 * page until the user accepts.
 */
export function proposeBaselines(page: GePage, visibleLayerIds: ReadonlySet<string>): ProposedLine[] {
  const assigned = new Set<string>()
  for (const ln of page.lines ?? []) {
    for (const w of ln.words) assigned.add(w.signId)
  }
  type Box = { id: string; x: number; x2: number; y: number; bottom: number; h: number }
  const boxes: Box[] = []
  for (const layer of page.layers) {
    if (!visibleLayerIds.has(layer.id)) continue
    for (const sign of layer.signs) {
      if (sign.isLabel || assigned.has(sign.id)) continue
      const b = shapeBounds(sign.shape)
      if (b.w <= 0 || b.h <= 0) continue
      boxes.push({ id: sign.id, x: b.x, x2: b.x + b.w, y: b.y, bottom: b.y + b.h, h: b.h })
    }
  }
  if (boxes.length === 0) return []

  const hs = boxes.map((b) => b.h).sort((a, b) => a - b)
  const medH = hs[Math.floor(hs.length / 2)]
  const yTol = Math.max(14, medH * 0.45)
  const interlinearTol = Math.max(10, medH * 0.28)

  boxes.sort((a, b) => a.bottom - b.bottom || a.x - b.x)

  const clusters: { items: Box[]; medBottom: number }[] = []
  const xOverlapRatio = (a: Box, b: Box) => {
    const ov = Math.min(a.x2, b.x2) - Math.max(a.x, b.x)
    if (ov <= 0) return 0
    return ov / Math.min(a.x2 - a.x, b.x2 - b.x)
  }

  for (const box of boxes) {
    let bestIdx = -1
    let bestDist = Infinity
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i]
      const dist = Math.abs(box.bottom - c.medBottom)
      if (dist > yTol || dist >= bestDist) continue
      // Avoid merging an interlinear replacement directly above/below an existing word.
      const collidesVertically = c.items.some((other) => xOverlapRatio(box, other) > 0.5 && Math.abs(box.bottom - other.bottom) > interlinearTol)
      if (collidesVertically) continue
      bestIdx = i
      bestDist = dist
    }
    if (bestIdx < 0) {
      clusters.push({ items: [box], medBottom: box.bottom })
    } else {
      const c = clusters[bestIdx]
      c.items.push(box)
      const bs = c.items.map((it) => it.bottom).sort((a, b) => a - b)
      c.medBottom = bs[Math.floor(bs.length / 2)]
    }
  }

  clusters.sort((a, b) => a.medBottom - b.medBottom)
  return clusters.map((c) => {
    c.items.sort((a, b) => a.x - b.x || a.y - b.y)
    const y = Math.round(clamp(c.medBottom, 0, page.height))
    const minX = Math.round(clamp(Math.min(...c.items.map((it) => it.x)) - 8, 0, page.width))
    const maxX = Math.round(clamp(Math.max(...c.items.map((it) => it.x2)) + 8, 0, page.width))
    const x2 = maxX <= minX ? Math.min(page.width, minX + 2) : maxX
    return {
      baseline: [
        [minX, y],
        [x2, y],
      ] as [[number, number], [number, number]],
      wordSignIds: c.items.map((it) => it.id),
    }
  })
}

/** Add multiple proposed baselines in one edit step, then renumber top-to-bottom. */
export function applyProposedLines(
  page: GePage,
  proposals: ProposedLine[],
  makeId: (taken: ReadonlySet<string>) => string = newLineId,
): GePage {
  if (proposals.length === 0) return page
  let next = page
  for (const prop of proposals) {
    const id = makeId(allPageIds(next))
    next = addLine(next, id, prop.baseline, prop.wordSignIds)
  }
  return renumberLines(next)
}

/** Left edge (image px) where a word is drawn in the typeset view. */
export function wordDisplayX(word: GeLineWord, sign: GeSign): number {
  return word.ulx ?? shapeBounds(sign.shape).x
}

/** Round baseline points to whole pixels and clamp inside the surface. */
export function fitBaseline(points: [number, number][], width: number, height: number): [number, number][] {
  const out: [number, number][] = points.map(([x, y]) => [Math.round(clamp(x, 0, width)), Math.round(clamp(y, 0, height))])
  // Keep a two-point horizontal baseline ordered left-to-right.
  if (out.length === 2 && out[0][1] === out[1][1] && out[0][0] > out[1][0]) {
    return [out[1], out[0]]
  }
  return out
}

/**
 * A new xml:id for a line: `ln_` and 8 random letters/digits, not used anywhere
 * on the page yet.
 */
export function newLineId(taken: ReadonlySet<string>, random: () => number = Math.random): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789'
  for (;;) {
    let id = 'ln_'
    for (let i = 0; i < 8; i++) id += abc[Math.floor(random() * abc.length)]
    if (!taken.has(id)) return id
  }
}

/**
 * Signs that a newly drawn horizontal baseline from `x1` to `x2` at `y` should
 * pick up: visible, non-label, not already in another line, overlapping the x
 * span and either crossing `y` or ending within a small margin above `y`.
 * Returned left-to-right.
 */
export function findCandidateSignsForBaseline(
  page: GePage,
  visibleLayerIds: ReadonlySet<string>,
  x1: number,
  x2: number,
  y: number,
): string[] {
  const loX = Math.min(x1, x2)
  const hiX = Math.max(x1, x2)
  const assigned = new Set<string>()
  for (const ln of page.lines ?? []) {
    for (const w of ln.words) assigned.add(w.signId)
  }
  const hits: { id: string; x: number; y: number }[] = []
  for (const layer of page.layers) {
    if (!visibleLayerIds.has(layer.id)) continue
    for (const sign of layer.signs) {
      if (sign.isLabel || assigned.has(sign.id)) continue
      const b = shapeBounds(sign.shape)
      if (b.x > hiX || b.x + b.w < loX) continue
      const margin = Math.max(12, b.h * 0.25)
      if (b.y <= y && b.y + b.h + margin >= y) {
        hits.push({ id: sign.id, x: b.x, y: b.y })
      }
    }
  }
  hits.sort((a, b) => a.x - b.x || a.y - b.y)
  return hits.map((h) => h.id)
}

function allPageIds(page: GePage): Set<string> {
  const ids = new Set<string>()
  for (const l of page.layers) {
    ids.add(l.id)
    for (const s of l.signs) ids.add(s.id)
  }
  for (const ln of page.lines ?? []) ids.add(ln.id)
  return ids
}

/**
 * Add a baseline to the page, inserted in top-to-bottom order by baseline y.
 * Only existing, non-label, unassigned signs are kept from `wordSignIds`.
 */
export function addLine(
  page: GePage,
  id: string,
  baseline: [number, number][],
  wordSignIds: string[] = [],
  n?: string,
): GePage {
  if (!id || allPageIds(page).has(id) || baseline.length < 2) return page
  const fitted = fitBaseline(baseline, page.width, page.height)
  const existing = page.lines ?? []
  const assigned = new Set<string>()
  for (const ln of existing) {
    for (const w of ln.words) assigned.add(w.signId)
  }
  const words: GeLineWord[] = []
  const added = new Set<string>()
  for (const sid of wordSignIds) {
    if (added.has(sid) || assigned.has(sid)) continue
    const s = signById(page, sid)
    if (!s || s.isLabel) continue
    added.add(sid)
    words.push({ signId: sid })
  }
  const line: GeLine = {
    id,
    n: (n ?? String(existing.length + 1)).trim() || String(existing.length + 1),
    baseline: fitted,
    words,
  }
  const y = lineBaselineY(line)
  const insertAt = existing.findIndex((ln) => lineBaselineY(ln) > y)
  const next = existing.slice()
  if (insertAt < 0) next.push(line)
  else next.splice(insertAt, 0, line)
  return { ...page, lines: next }
}

export interface LinePatch {
  n?: string
  fontSize?: number | null
  baseline?: [number, number][]
}

/** Update a line's number, per-line font size, or baseline points. */
export function updateLine(page: GePage, lineId: string, patch: LinePatch): GePage {
  const lines = page.lines ?? []
  const i = lines.findIndex((ln) => ln.id === lineId)
  if (i < 0) return page
  const prev = lines[i]
  const nextLine: GeLine = { ...prev }
  if (patch.n !== undefined) nextLine.n = patch.n.trim()
  if ('fontSize' in patch) {
    const v = patch.fontSize
    const rounded = v === null || v === undefined ? NaN : Math.round(v * 10) / 10
    if (!Number.isFinite(rounded) || rounded <= 0) delete nextLine.fontSize
    else nextLine.fontSize = rounded
  }
  if (patch.baseline !== undefined) {
    if (patch.baseline.length < 2) return page
    nextLine.baseline = fitBaseline(patch.baseline, page.width, page.height)
  }
  const next = lines.slice()
  next[i] = nextLine
  return { ...page, lines: next }
}

/** Move a line up (-1) or down (+1) in the list. */
export function moveLine(page: GePage, lineId: string, delta: -1 | 1): GePage {
  const lines = page.lines ?? []
  const i = lines.findIndex((ln) => ln.id === lineId)
  const j = i + delta
  if (i < 0 || j < 0 || j >= lines.length) return page
  const next = lines.slice()
  ;[next[i], next[j]] = [next[j], next[i]]
  return { ...page, lines: next }
}

/** Sort lines top-to-bottom by baseline y and renumber `@n` as 1, 2, 3, ... */
export function renumberLines(page: GePage): GePage {
  const lines = page.lines ?? []
  if (lines.length === 0) return page
  const sorted = lines
    .map((ln, idx) => ({ ln, idx, y: lineBaselineY(ln) }))
    .sort((a, b) => a.y - b.y || a.idx - b.idx)
    .map(({ ln }, i) => ({ ...ln, n: String(i + 1) }))
  return { ...page, lines: sorted }
}

/** Delete a line. Its signs are left untouched. */
export function deleteLine(page: GePage, lineId: string): GePage {
  const lines = page.lines ?? []
  if (!lines.some((ln) => ln.id === lineId)) return page
  const next = lines.filter((ln) => ln.id !== lineId)
  if (next.length === 0) {
    const copy: GePage = { ...page }
    delete copy.lines
    delete copy.typesetFontSize
    return copy
  }
  return { ...page, lines: next }
}

/** Add an unassigned non-label sign to a line, inserted in left-to-right x order. */
export function addWordToLine(page: GePage, lineId: string, signId: string): GePage {
  const lines = page.lines ?? []
  const i = lines.findIndex((ln) => ln.id === lineId)
  if (i < 0) return page
  const sign = signById(page, signId)
  if (!sign || sign.isLabel) return page
  if (lineOfSign(page, signId)) return page
  const targetX = shapeBounds(sign.shape).x
  const words = lines[i].words.slice()
  const pos = words.findIndex((w) => {
    const s = signById(page, w.signId)
    return s ? wordDisplayX(w, s) > targetX : false
  })
  const entry: GeLineWord = { signId }
  if (pos < 0) words.push(entry)
  else words.splice(pos, 0, entry)
  const next = lines.slice()
  next[i] = { ...lines[i], words }
  return { ...page, lines: next }
}

/** Remove a sign from a line (the sign itself is kept). */
export function removeWordFromLine(page: GePage, lineId: string, signId: string): GePage {
  const lines = page.lines ?? []
  const i = lines.findIndex((ln) => ln.id === lineId)
  if (i < 0 || !lines[i].words.some((w) => w.signId === signId)) return page
  const next = lines.slice()
  next[i] = { ...lines[i], words: lines[i].words.filter((w) => w.signId !== signId) }
  return { ...page, lines: next }
}

/** Remove a sign from whichever line holds it (used when a sign is deleted or turned into a label). */
export function removeSignFromAllLines(page: GePage, signId: string): GePage {
  const lines = page.lines
  if (!lines || !lines.some((ln) => ln.words.some((w) => w.signId === signId))) return page
  return {
    ...page,
    lines: lines.map((ln) => (ln.words.some((w) => w.signId === signId) ? { ...ln, words: ln.words.filter((w) => w.signId !== signId) } : ln)),
  }
}

/**
 * Shift-click toggle: if `signId` is in `lineId`, remove it; if it is in no line
 * (and is not a label), add it to `lineId`; if it belongs to another line, leave
 * the page unchanged.
 */
export function toggleWordInLine(page: GePage, lineId: string, signId: string): GePage {
  const owner = lineOfSign(page, signId)
  if (owner?.id === lineId) return removeWordFromLine(page, lineId, signId)
  if (owner) return page
  return addWordToLine(page, lineId, signId)
}

/** Move a word one place left (-1) or right (+1) within its line. */
export function moveWordInLine(page: GePage, lineId: string, signId: string, delta: -1 | 1): GePage {
  const lines = page.lines ?? []
  const i = lines.findIndex((ln) => ln.id === lineId)
  if (i < 0) return page
  const words = lines[i].words
  const wi = words.findIndex((w) => w.signId === signId)
  const wj = wi + delta
  if (wi < 0 || wj < 0 || wj >= words.length) return page
  const nextWords = words.slice()
  ;[nextWords[wi], nextWords[wj]] = [nextWords[wj], nextWords[wi]]
  const next = lines.slice()
  next[i] = { ...lines[i], words: nextWords }
  return { ...page, lines: next }
}

export interface LineWordPatch {
  ulx?: number | null
  fontSize?: number | null
}

/** Set or reset a word's horizontal position (`ulx`) or per-word font size. */
export function updateLineWord(page: GePage, lineId: string, signId: string, patch: LineWordPatch): GePage {
  const lines = page.lines ?? []
  const i = lines.findIndex((ln) => ln.id === lineId)
  if (i < 0) return page
  const wi = lines[i].words.findIndex((w) => w.signId === signId)
  if (wi < 0) return page
  const nextWord: GeLineWord = { ...lines[i].words[wi] }
  if ('ulx' in patch) {
    const v = patch.ulx
    if (v === null || v === undefined || !Number.isFinite(v)) delete nextWord.ulx
    else nextWord.ulx = Math.round(clamp(v, 0, page.width))
  }
  if ('fontSize' in patch) {
    const v = patch.fontSize
    const rounded = v === null || v === undefined ? NaN : Math.round(v * 10) / 10
    if (!Number.isFinite(rounded) || rounded <= 0) delete nextWord.fontSize
    else nextWord.fontSize = rounded
  }
  const nextWords = lines[i].words.slice()
  nextWords[wi] = nextWord
  const next = lines.slice()
  next[i] = { ...lines[i], words: nextWords }
  return { ...page, lines: next }
}

/** Set or clear the page default typeset font size (`tagsDecl/rendition#ts_page`). */
export function setPageFontSize(page: GePage, fontSize: number | null): GePage {
  const rounded = fontSize === null ? NaN : Math.round(fontSize * 10) / 10
  if (!Number.isFinite(rounded) || rounded <= 0) {
    if (page.typesetFontSize === undefined) return page
    const copy: GePage = { ...page }
    delete copy.typesetFontSize
    return copy
  }
  if (page.typesetFontSize === rounded) return page
  return { ...page, typesetFontSize: rounded }
}

/**
 * Measure the width of a string at `fontSize` (image pixels) in the roman typeset
 * font. Falls back to an average glyph-width estimate when Canvas is unavailable
 * (e.g. in jsdom unit tests).
 */
let measureCtx: CanvasRenderingContext2D | null | undefined
export function measureTypesetWidth(text: string, fontSize: number): number {
  if (!text) return 0
  if (measureCtx === undefined) {
    try {
      measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
    } catch {
      measureCtx = null
    }
  }
  if (measureCtx) {
    measureCtx.font = `${fontSize}px ${TYPESET_FONT_FAMILY}`
    const w = measureCtx.measureText(text).width
    if (w > 0) return w
  }
  return text.length * fontSize * 0.52
}

/**
 * Return the set of `signId`s on `line` whose typeset boxes overlap horizontally
 * with another word on the same line. Words are never moved automatically; this
 * only flags overlaps for the UI.
 */
export function detectLineOverlaps(
  page: GePage,
  line: GeLine,
  measureWidth: (text: string, fontSize: number) => number = measureTypesetWidth,
): Set<string> {
  const placed: { signId: string; x: number; end: number }[] = []
  for (const w of line.words) {
    const sign = signById(page, w.signId)
    if (!sign || !sign.text) continue
    const x = wordDisplayX(w, sign)
    const width = measureWidth(sign.text, effectiveFontSize(page, line, w))
    if (width <= 0) continue
    placed.push({ signId: w.signId, x, end: x + width })
  }
  placed.sort((a, b) => a.x - b.x)
  const overlaps = new Set<string>()
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      if (placed[j].x < placed[i].end) {
        overlaps.add(placed[i].signId)
        overlaps.add(placed[j].signId)
      } else {
        break
      }
    }
  }
  return overlaps
}

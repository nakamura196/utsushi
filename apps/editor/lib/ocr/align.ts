// Giving positions to lines read by an engine that returns text only.
//
// TongGuOCR reads a whole page well and in the right order, but says nothing
// about where each line is. Another engine's reading of the same image has the
// positions; a line gets the box of the line there that reads most alike.

import type { OcrDetection } from './types'

/** Below this share of matching characters two lines are not the same line. */
const MIN_SIMILARITY = 0.5

function editDistance(a: string[], b: string[]): number {
  let prev = b.map((_, j) => j + 1)
  prev.unshift(0)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = row
  }
  return prev[b.length]
}

/** 1 for the same text, 0 for nothing in common. Counts characters, not UTF-16
 *  units, so a CJK Extension B glyph is one character. */
export function similarity(a: string, b: string): number {
  const x = Array.from(a)
  const y = Array.from(b)
  const longest = Math.max(x.length, y.length)
  return longest === 0 ? 0 : 1 - editDistance(x, y) / longest
}

/** Pair each of `texts` with at most one of `placed`, most alike first; longer
 *  lines go before shorter ones, and among equals the one at about the same
 *  point of the page (a gloss like 「切」 repeats many times). The order of
 *  `texts` is kept. A line with no counterpart gets `box: null`. `unused` are the
 *  lines of `placed` that went to no one: noise, or text the other engine missed. */
export function placeLines(
  texts: string[],
  placed: OcrDetection[],
): { lines: OcrDetection[]; unused: OcrDetection[] } {
  const boxes = placed.filter((d) => d.box && d.text)
  const pairs: { i: number; j: number; score: number; length: number; gap: number }[] = []
  texts.forEach((text, i) => {
    boxes.forEach((d, j) => {
      const score = similarity(text, d.text)
      if (score < MIN_SIMILARITY) return
      pairs.push({
        i,
        j,
        score,
        length: Math.min(text.length, d.text.length),
        gap: Math.abs(i / texts.length - j / boxes.length),
      })
    })
  })
  pairs.sort((p, q) => q.score - p.score || q.length - p.length || p.gap - q.gap)

  const boxOf = new Map<number, OcrDetection['box']>()
  const used = new Set<number>()
  for (const { i, j } of pairs) {
    if (boxOf.has(i) || used.has(j)) continue
    boxOf.set(i, boxes[j].box)
    used.add(j)
  }
  return {
    lines: texts.map((text, i) => ({ text, box: boxOf.get(i) ?? null })),
    unused: boxes.filter((_, j) => !used.has(j)),
  }
}

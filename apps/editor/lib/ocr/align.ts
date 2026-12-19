// Giving positions to lines read by an engine that returns text only.
//
// TongGuOCR reads a whole page well and in the right order, but says nothing
// about where each line is. Another engine's reading of the same image has the
// positions; a line gets the box of the line there that reads most alike.

import type { OcrDetection } from './types'

/** Below this share of matching characters two lines are not the same line. */
const MIN_SIMILARITY = 0.5

/** Lines of this many characters are distinct enough to fix the order by. */
const ANCHOR_LENGTH = 3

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

interface Pair {
  i: number
  j: number
  score: number
  length: number
}

/** Pairs of the long lines that keep both readings in order, with the most
 *  matching characters in total (a longest common subsequence with weights). */
function anchorsInOrder(pairs: Pair[], n: number, m: number): Pair[] {
  const at = new Map<number, Pair>()
  for (const p of pairs) if (p.length >= ANCHOR_LENGTH) at.set(p.i * m + p.j, p)
  const weight = (p: Pair) => p.score * p.length

  // best[i][j]: the most that lines i.. and boxes j.. can give.
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const p = at.get(i * m + j)
      best[i][j] = Math.max(
        best[i + 1][j],
        best[i][j + 1],
        p ? weight(p) + best[i + 1][j + 1] : 0,
      )
    }
  }

  const anchors: Pair[] = []
  for (let i = 0, j = 0; i < n && j < m; ) {
    const p = at.get(i * m + j)
    if (p && best[i][j] === weight(p) + best[i + 1][j + 1]) {
      anchors.push(p)
      i++
      j++
    } else if (best[i][j] === best[i + 1][j]) i++
    else j++
  }
  return anchors
}

/** Pair each of `texts` with at most one of `placed`; both are in reading order.
 *
 *  The long lines are matched first, in order. A short line is then looked for
 *  only between the long ones around it: a gloss like 「二合」 or 「四十」 comes
 *  many times on a page, and the one that reads most alike may be columns away.
 *  There, the most alike go first, longer lines before shorter ones, and among
 *  equals the one at about the same point.
 *
 *  The order of `texts` is kept. A line with no counterpart gets `box: null`.
 *  `unused` are the lines of `placed` that went to no one: noise, or text the
 *  other engine missed. */
export function placeLines(
  texts: string[],
  placed: OcrDetection[],
): { lines: OcrDetection[]; unused: OcrDetection[] } {
  const boxes = placed.filter((d) => d.box && d.text)
  const pairs: Pair[] = []
  texts.forEach((text, i) => {
    boxes.forEach((d, j) => {
      const score = similarity(text, d.text)
      if (score < MIN_SIMILARITY) return
      pairs.push({ i, j, score, length: Math.min(Array.from(text).length, Array.from(d.text).length) })
    })
  })

  const boxOf = new Map<number, OcrDetection['box']>()
  const used = new Set<number>()
  const take = ({ i, j }: Pair) => {
    boxOf.set(i, boxes[j].box)
    used.add(j)
  }

  const anchors = anchorsInOrder(pairs, texts.length, boxes.length)
  anchors.forEach(take)

  const ends = [{ i: -1, j: -1 }, ...anchors, { i: texts.length, j: boxes.length }]
  for (let k = 1; k < ends.length; k++) {
    const [from, to] = [ends[k - 1], ends[k]]
    const gap = (p: Pair) =>
      Math.abs((p.i - from.i) / (to.i - from.i) - (p.j - from.j) / (to.j - from.j))
    pairs
      .filter((p) => p.i > from.i && p.i < to.i && p.j > from.j && p.j < to.j)
      .sort((p, q) => q.score - p.score || q.length - p.length || gap(p) - gap(q))
      .forEach((p) => {
        if (!boxOf.has(p.i) && !used.has(p.j)) take(p)
      })
  }

  // The two engines may read blocks in a different order. What is still left is
  // paired out of order only if there is nothing else it could be.
  const candidates = (of: (p: Pair) => boolean) => pairs.filter(of).length
  for (const p of pairs) {
    if (boxOf.has(p.i) || used.has(p.j)) continue
    if (candidates((q) => q.i === p.i) === 1 && candidates((q) => q.j === p.j) === 1) take(p)
  }

  return {
    lines: texts.map((text, i) => ({ text, box: boxOf.get(i) ?? null })),
    unused: boxes.filter((_, j) => !used.has(j)),
  }
}

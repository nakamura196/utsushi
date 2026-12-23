// What the engines leave out of the text of a printed column, taken from the image:
// a small gloss of one character, and the empty space between verses.
//
// TongGuOCR gives a gloss printed on the right half of a column (a number, 引, 上) as one
// more character of the line, because there is no second gloss line beside it, and it
// says nothing about empty cells. Both can be seen in the image: the left half of the
// column, or all of it, stays empty there. The text itself is never changed, only cut.

import type { OcrDetection, OcrInput } from './types'

/** What to do with an empty space inside a line: nothing, write a full-width space,
 *  or make a line of its own from what follows. */
export type SpaceMode = 'ignore' | 'space' | 'split'

export interface LayoutOptions {
  spaces: SpaceMode
  /** Cut out single small glosses. */
  glosses: boolean
}

export interface GrayImage {
  width: number
  height: number
  /** One byte per pixel, rows from the top. */
  data: Uint8Array | Uint8ClampedArray
}

/** Characters printed as a single small gloss: numbers and the marks of dhāraṇī
 *  readings. Anything else that looks like one is left in the line, because a wrong
 *  cut is worse than none. */
const GLOSSES = new Set('一二三四五六七八九十百引上去平入合切反聲呼短長重輕')
/** Characters of a few level strokes, with empty paper above and below them. */
const FLAT = new Set('一二三亖')

const FULL_WIDTH_SPACE = '　'

/** A line narrower than this share of the page's columns is a gloss line itself. */
const COLUMN_SHARE = 0.75
/** A line whose characters would be lower than this share of the page's does not fit its box. */
const FIT_SHARE = 0.75
/** Darker than the paper by this much is ink. */
const INK = 60

/** The height of dirt, as a share of the width. The thinnest stroke, 一, has 0.07. */
const SPECK = 0.04

interface Rows {
  /** Darker than this is ink. */
  threshold: number
  left: boolean[]
  right: boolean[]
  middle: boolean[]
}

/** For each row of the box, whether there is ink in the left half, the right half and
 *  the middle. The edges are left out: the ruled lines between columns are there. */
function inkRows(image: GrayImage, x: number, y: number, w: number, h: number): Rows {
  const counts = new Uint32Array(256)
  const each = (from: number, to: number, row: number, see: (v: number) => void) => {
    const start = Math.max(0, x + Math.floor(w * from))
    const end = Math.min(image.width, x + Math.floor(w * to))
    for (let i = start; i < end; i++) see(image.data[(y + row) * image.width + i])
  }
  let pixels = 0
  for (let r = 0; r < h; r++) {
    each(0, 1, r, (v) => {
      counts[v]++
      pixels++
    })
  }
  let paper = 0
  for (let seen = counts[0]; seen < pixels / 2; seen += counts[paper]) paper++
  const threshold = paper - INK
  const has = (from: number, to: number, share: number) =>
    Array.from({ length: h }, (_, r) => {
      let ink = 0
      let all = 0
      each(from, to, r, (v) => {
        all++
        if (v < threshold) ink++
      })
      return ink > all * share
    })
  return { threshold, left: has(0.12, 0.46, 0.06), right: has(0.5, 0.9, 0.03), middle: has(0.2, 0.8, 0.03) }
}

/** Stretches [from, to) of `rows` without ink, at least `least` long. Ink on `speck` rows
 *  or fewer is dirt and does not end a stretch. */
function emptyRuns(rows: boolean[], least: number, speck: number): [number, number][] {
  const runs: [number, number][] = []
  for (let i = 0; i < rows.length; ) {
    if (rows[i]) {
      i++
      continue
    }
    const from = i
    while (i < rows.length && !rows[i]) i++
    const last = runs[runs.length - 1]
    if (last && from - last[1] <= speck) last[1] = i
    else runs.push([from, i])
  }
  return runs.filter(([from, to]) => to - from >= least)
}

const inkSpan = (rows: boolean[], from: number, to: number): [number, number] | null => {
  const first = rows.indexOf(true, from)
  if (first < 0 || first >= to) return null
  return [first, rows.lastIndexOf(true, to - 1) + 1]
}

/** Where the ink of a gloss has its centre, at the least, and how much of it may lie left
 *  of the middle. A full-size 十 has its centre at up to 0.67, but its stem is in the
 *  middle. On 23 pages of ordinary text these two cut nothing. */
const GLOSS_CENTRE = 0.64
const GLOSS_LEFT = 0.1

interface Gloss {
  /** The character's place in the line. */
  at: number
  top: number
  bottom: number
}

/** Whether the ink of these rows keeps to the right half, as a small gloss does. A 十 or
 *  a 上 of full size also leaves the left half empty, above and below its stroke. */
function keepsRight(columns: Uint32Array, w: number): boolean {
  let all = 0
  let centre = 0
  let left = 0
  columns.forEach((ink, i) => {
    all += ink
    centre += ink * i
    if (i < w * 0.5) left += ink
  })
  return all > 0 && centre / all >= w * GLOSS_CENTRE && left <= all * GLOSS_LEFT
}

/** The single glosses of a column, top to bottom. `inkColumns` counts the ink of some
 *  rows by its distance from the left edge. */
function findGlosses(
  chars: string[],
  rows: Rows,
  w: number,
  cell: number,
  inkColumns: (from: number, to: number) => Uint32Array,
): Gloss[] {
  const whole = inkSpan(rows.middle, 0, rows.middle.length)
  if (!whole) return []
  const glosses: Gloss[] = []
  for (const [from, to] of emptyRuns(rows.left, w * 0.5, w * SPECK)) {
    // The characters above and below may reach a little into the stretch.
    let [top, bottom] = [from, to]
    while (top < from + w * 0.2 && from > 0 && rows.right[top]) top++
    while (bottom > to - w * 0.2 && to < rows.left.length && rows.right[bottom - 1]) bottom--
    const ink = inkSpan(rows.right, top, bottom)
    if (!ink || ink[1] - ink[0] < w * 0.02 || ink[1] - ink[0] > w * 0.95) continue
    if (!keepsRight(inkColumns(ink[0], ink[1]), w)) continue
    const guess = ((ink[0] + ink[1]) / 2 - whole[0]) / cell - 0.5
    // So thin a stroke is a 一 or dirt.
    const thin = ink[1] - ink[0] < w * 0.08
    let best = -1
    for (let i = (glosses[glosses.length - 1]?.at ?? -1) + 1; i < chars.length; i++) {
      if (!(thin ? chars[i] === '一' : GLOSSES.has(chars[i])) || Math.abs(i - guess) > 1.6) continue
      if (best < 0 || Math.abs(i - guess) < Math.abs(best - guess)) best = i
    }
    if (best >= 0) glosses.push({ at: best, top: ink[0], bottom: ink[1] })
  }
  return glosses
}

/** The places in a line where an empty cell is, with the rows it takes. */
function findSpaces(chars: string[], middle: boolean[], from: number, to: number, w: number) {
  const whole = inkSpan(middle, from, to)
  if (!whole || chars.length < 2) return []
  const gaps = emptyRuns(middle.slice(whole[0], whole[1]), w * 0.55, w * SPECK)
  const empty = gaps.reduce((sum, [a, b]) => sum + b - a, 0)
  const cell = (whole[1] - whole[0] - empty) / chars.length
  let before = 0
  return gaps.flatMap(([a, b]) => {
    const at = Math.round((a - before) / cell)
    before += b - a
    if (at <= 0 || at >= chars.length) return []
    const flat = FLAT.has(chars[at - 1]) || FLAT.has(chars[at])
    return b - a >= w * (flat ? 0.8 : 0.55) ? [{ at, top: whole[0] + a, bottom: whole[0] + b }] : []
  })
}

/** Longest edge looked at. The shares above were measured on images of this size. */
const MAX_EDGE = 2400

function toGray(input: OcrInput): { image: GrayImage; scale: number } | null {
  const w = 'naturalWidth' in input ? input.naturalWidth || input.width : input.width
  const h = 'naturalHeight' in input ? input.naturalHeight || input.height : input.height
  if (!w || !h) return null
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h))
  const width = Math.max(1, Math.round(w * scale))
  const height = Math.max(1, Math.round(h * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(input as CanvasImageSource, 0, 0, width, height)
  const rgba = ctx.getImageData(0, 0, width, height).data
  const data = new Uint8Array(width * height)
  for (let i = 0; i < data.length; i++) {
    data[i] = (rgba[i * 4] * 299 + rgba[i * 4 + 1] * 587 + rgba[i * 4 + 2] * 114) / 1000
  }
  // A book is read page after page: give the pixels back now, not when they are collected.
  canvas.width = 0
  canvas.height = 0
  return { image: { width, height, data }, scale }
}

/** `refineLayout` for the image an engine has read; the boxes are in its pixels. */
export function refineReading(detections: OcrDetection[], input: OcrInput, options: LayoutOptions): OcrDetection[] {
  if (!options.glosses && options.spaces === 'ignore') return detections
  const gray = toGray(input)
  if (!gray) return detections
  const { image, scale } = gray
  const scaled = (k: number) => (d: OcrDetection): OcrDetection => ({
    ...d,
    box: d.box && [d.box[0] * k, d.box[1] * k, d.box[2] * k, d.box[3] * k],
  })
  if (scale === 1) return refineLayout(detections, image, options)
  return refineLayout(detections.map(scaled(scale)), image, options).map(scaled(1 / scale))
}

/** Cut the lines at single glosses and empty spaces, as asked. Lines that are not
 *  upright columns, and those without a box, stay as they are. */
export function refineLayout(detections: OcrDetection[], image: GrayImage, options: LayoutOptions): OcrDetection[] {
  if (!options.glosses && options.spaces === 'ignore') return detections
  const upright = detections.filter((d) => d.box && d.box[3] > d.box[2] * 1.5)
  const widths = upright.map((d) => d.box![2]).sort((a, b) => a - b)
  const column = widths[Math.floor(widths.length * 0.95)] ?? 0
  const cells = upright
    .filter((d) => d.box![2] >= column * COLUMN_SHARE && Array.from(d.text).length >= 3)
    .map((d) => d.box![3] / Array.from(d.text).length)
    .sort((a, b) => a - b)
  const cell = cells[cells.length >> 1] ?? 0

  return detections.flatMap((d) => {
    if (!d.box || !upright.includes(d) || d.box[2] < column * COLUMN_SHARE) return [d]
    const x = Math.round(d.box[0])
    const y = Math.max(0, Math.round(d.box[1]))
    const w = Math.round(d.box[2])
    const h = Math.min(image.height, Math.round(d.box[1] + d.box[3])) - y
    if (h <= w) return [d]
    const chars = Array.from(d.text)
    // Too many characters for the box: it belongs to another line, so nothing can be placed.
    if (h / chars.length < cell * FIT_SHARE) return [d]
    const rows = inkRows(image, x, y, w, h)

    const inkColumns = (from: number, to: number) => {
      const columns = new Uint32Array(w)
      for (let r = from; r < to; r++) {
        // Without the edges, as above.
        for (let i = Math.ceil(w * 0.12); i < w * 0.9; i++) {
          if (image.data[(y + r) * image.width + x + i] < rows.threshold) columns[i]++
        }
      }
      return columns
    }

    const lines: OcrDetection[] = []
    const add = (text: string, top: number, bottom: number, left = d.box![0], width = d.box![2]) =>
      lines.push({ ...d, text, box: [left, y + top, width, bottom - top] })

    const addColumn = (from: number, to: number, top: number, bottom: number) => {
      if (to <= from) return
      const own = chars.slice(from, to)
      const spaces = options.spaces === 'ignore' ? [] : findSpaces(own, rows.middle, top, bottom, w)
      if (options.spaces === 'space') {
        const cuts = new Set(spaces.map((s) => s.at))
        add(own.map((c, i) => (cuts.has(i) ? FULL_WIDTH_SPACE + c : c)).join(''), top, bottom)
        return
      }
      let at = 0
      let start = top
      for (const s of spaces) {
        if (s.at <= at) continue
        add(own.slice(at, s.at).join(''), start, s.top)
        at = s.at
        start = s.bottom
      }
      add(own.slice(at).join(''), start, bottom)
    }

    let at = 0
    let top = 0
    for (const g of options.glosses ? findGlosses(chars, rows, w, h / chars.length, inkColumns) : []) {
      addColumn(at, g.at, top, g.top)
      add(chars[g.at], g.top, g.bottom, d.box[0] + d.box[2] / 2, d.box[2] / 2)
      at = g.at + 1
      top = g.bottom
    }
    addColumn(at, chars.length, top, h)
    return lines.length > 1 || lines[0]?.text !== d.text ? lines : [d]
  })
}

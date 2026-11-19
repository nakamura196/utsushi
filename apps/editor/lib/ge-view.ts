// Display helpers for the genetic editor: which image to load, and which sign a click hits.
import type { GeLayer, GePage, GeShape, GeSign } from '@/lib/ge-profile'

/** `…/{region}/{size}/{rotation}/{quality}.{format}` of a IIIF Image API request. */
const IIIF_REQUEST = /^(.*)\/([^/]+)\/([^/]+)\/(!?\d+(?:\.\d+)?)\/([a-z]+)\.([a-z0-9]+)$/i

export const isAbsoluteUrl = (url: string) => /^[a-z][a-z0-9+.-]*:/i.test(url)

/**
 * The OpenSeadragon tile source for a page image. Sign coordinates are in the
 * pixels of the graphic itself, so only a whole-image IIIF request (`full`
 * region) may be swapped for the tiled `info.json`. A region request (a half
 * page) or a plain image is loaded as one picture.
 */
export function geTileSource(url: string): string | { type: 'image'; url: string } {
  const m = url.match(IIIF_REQUEST)
  if (m && m[2] === 'full' && /^(full|max)$/.test(m[3]) && m[4] === '0') return `${m[1]}/info.json`
  if (/\/info\.json$/i.test(url)) return url
  return { type: 'image', url }
}

function pointInPolygon(x: number, y: number, pts: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function distanceToSegment(x: number, y: number, [x1, y1]: [number, number], [x2, y2]: [number, number]): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2))
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))
}

/** Whether a point (image pixels) hits a shape. Lines count within `tolerance` pixels. */
export function hitsShape(s: GeShape, x: number, y: number, tolerance: number): boolean {
  if (s.kind === 'rect') return x >= s.ulx && x <= s.lrx && y >= s.uly && y <= s.lry
  if (s.kind === 'polygon' && s.points.length >= 3 && pointInPolygon(x, y, s.points)) return true
  for (let i = 1; i < s.points.length; i++) {
    if (distanceToSegment(x, y, s.points[i - 1], s.points[i]) <= tolerance) return true
  }
  return false
}

const area = (s: GeShape) => {
  if (s.kind === 'rect') return (s.lrx - s.ulx) * (s.lry - s.uly)
  if (s.kind !== 'polygon') return 0 // a line is picked before the areas around it
  let a = 0
  for (let i = 0, j = s.points.length - 1; i < s.points.length; j = i++) {
    a += (s.points[j][0] + s.points[i][0]) * (s.points[j][1] - s.points[i][1])
  }
  return Math.abs(a / 2)
}

/** The sign under a point in the visible layers; the smallest one wins when they overlap. */
export function signAt(
  layers: GeLayer[],
  visible: ReadonlySet<string>,
  x: number,
  y: number,
  tolerance: number,
): GeSign | null {
  let best: GeSign | null = null
  let bestArea = Infinity
  for (const layer of layers) {
    if (!visible.has(layer.id)) continue
    for (const sign of layer.signs) {
      if (!hitsShape(sign.shape, x, y, tolerance)) continue
      const a = area(sign.shape)
      if (a < bestArea) {
        best = sign
        bestArea = a
      }
    }
  }
  return best
}

/** The layer that holds a sign. */
export function layerOfSign(page: GePage, signId: string): GeLayer | undefined {
  return page.layers.find((l) => l.signs.some((s) => s.id === signId))
}

/** Colour for drawing a layer; layers without one get a neutral grey. */
export const layerColor = (layer: GeLayer) => layer.color || '#888888'

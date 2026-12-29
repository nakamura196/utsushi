// Producing an OCR input image for one zone, or for a whole page.
//
// Two paths:
//   - IIIF Image API: ask the server for just the region
//     (`{base}/{x,y,w,h}/full/0/default.jpg`). No full-page download.
//   - plain / bundled (same-origin, blob:, data:) images: load the full image
//     and crop it in a <canvas>.
// Zone coordinates live in the *declared* graphic pixel space (the `<graphic
// width/height>` attributes). For canvas crops we scale by natural/declared so
// the crop is correct even when the raster differs from the declared size.

import type { TEIZone } from '@tei-iiif-editor/shared-types'
import {
  resolveImageUrl,
  isIIIFImageApi,
  iiifServiceBase,
  buildRegionUrl,
} from '@/lib/bundle'

export interface CropContext {
  /** Raw `<graphic url>` for the page. */
  graphicUrl: string
  /** Bundle image map (object URLs for local/same-origin images). */
  imageSources: Map<string, string>
  /** `<graphic width>` attribute, e.g. "640px" — the space zones are authored in. */
  graphicWidth?: string
  /** `<graphic height>` attribute, e.g. "880px". */
  graphicHeight?: string
}

export interface CropResult {
  /** A canvas in the zone's pixel space, ready to hand to an engine. */
  canvas: HTMLCanvasElement
  /** Scale applied from declared px → natural px (1 for IIIF region crops). */
  scale: { x: number; y: number }
}

/** Parse a CSS-ish length like "640px" / "640" to a number, or undefined. */
function parseLength(value: string | undefined): number | undefined {
  if (!value) return undefined
  const n = parseFloat(value)
  return Number.isFinite(n) ? n : undefined
}

/** Rewrite a cross-origin http(s) image URL to load through our same-origin
 *  proxy, so the canvas stays CORS-clean even when the IIIF image server omits
 *  `Access-Control-Allow-Origin` on image responses. Same-origin, blob: and
 *  data: URLs load directly. */
function toLoadableUrl(url: string): string {
  if (/^(blob:|data:)/i.test(url)) return url
  try {
    const u = new URL(url, window.location.href)
    if (u.origin === window.location.origin) return url // same-origin: load as-is
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return `/api/iiif-proxy?url=${encodeURIComponent(u.href)}`
    }
    return url
  } catch {
    return url
  }
}

/** Load an <img> for a URL, requesting CORS so the pixels can be read back from
 *  a canvas. Cross-origin images go through the same-origin proxy. Rejects on
 *  error (the message keeps the original URL for diagnosis). */
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`))
    img.src = toLoadableUrl(url)
  })
}

function drawToCanvas(
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(dw))
  canvas.height = Math.max(1, Math.round(dh))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D canvas context')
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** Longest edge requested from a IIIF server for full-page OCR.
 *
 *  `full/full` of a scanned 見開き can be 10328×7760 / 38.6MB and take 40 s
 *  (candra.dhii.jp, 2026-09-25): the proxy gives up after 20 s and the
 *  platform caps a response at 4.5MB, so the page failed with "Failed to load
 *  image" before any engine ran. 2400px on that page is 4.2MB / 4.8 s, and
 *  every engine downsamples further anyway. Detections are scaled back into
 *  the zone space by `resolveTargetSpace`, which already handles a raster
 *  smaller than the IIIF full size. */
export const PAGE_OCR_MAX_EDGE = 2400

/** The URL full-page OCR loads: for IIIF, a downscaled `full/{w},` request
 *  when info.json says the page is larger than `PAGE_OCR_MAX_EDGE`; otherwise
 *  the page image as-is. Exported for tests. */
export async function pageImageUrl(ctx: CropContext): Promise<string> {
  const resolved = resolveImageUrl(ctx.graphicUrl, ctx.imageSources)
  const base = iiifServiceBase(resolved)
  if (!base) return resolved
  const full = await fetchIIIFFullSize(ctx.graphicUrl, ctx.imageSources)
  const longest = full ? Math.max(full.width, full.height) : 0
  if (full && longest > PAGE_OCR_MAX_EDGE) {
    const width = Math.max(1, Math.round((full.width * PAGE_OCR_MAX_EDGE) / longest))
    return `${base.replace(/\/$/, '')}/full/${width},/0/default.jpg`
  }
  // An info.json URL is not itself an image.
  return isIIIFImageApi(resolved) ? resolved : `${base.replace(/\/$/, '')}/full/max/0/default.jpg`
}

/** Load a cross-origin image straight from its server when it sends CORS
 *  headers (skipping the proxy's time and size limits), and through the proxy
 *  when it does not. */
function loadImageDirectFirst(url: string): Promise<HTMLImageElement> {
  if (toLoadableUrl(url) === url) return loadImage(url)
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`))
    img.src = url
  }).catch(() => loadImage(url))
}

/** Load the full page image (used by full-page OCR). */
export async function loadPageImage(ctx: CropContext): Promise<HTMLImageElement> {
  return loadImageDirectFirst(await pageImageUrl(ctx))
}

export interface RegionImage {
  /** The image handed to the engine. Its pixels map linearly onto `region`. */
  input: HTMLImageElement | HTMLCanvasElement
  /** The range read, in the zone (declared) pixel space. */
  region: { x: number; y: number; width: number; height: number }
}

/**
 * Load one range of the page for page OCR limited to that range — the way out
 * when the whole page trips the engine (a ruler read as 1,000 "lines").
 * Unlike `cropZone` (one line), the range can be most of a 見開き, so a IIIF
 * request asks for at most `PAGE_OCR_MAX_EDGE` on the long side, just as
 * whole-page OCR does. Other images are cropped from the full raster.
 */
export async function loadRegionImage(zone: TEIZone, ctx: CropContext): Promise<RegionImage> {
  const w = zone.lrx - zone.ulx
  const h = zone.lry - zone.uly
  if (w <= 0 || h <= 0) throw new Error('Zone has no area')
  const region = { x: zone.ulx, y: zone.uly, width: w, height: h }

  const resolved = resolveImageUrl(ctx.graphicUrl, ctx.imageSources)
  const base = iiifServiceBase(resolved)
  if (base && (isIIIFImageApi(resolved) || /\/info\.json$/i.test(resolved))) {
    const longest = Math.max(w, h)
    const size =
      longest > PAGE_OCR_MAX_EDGE
        ? `${Math.max(1, Math.round((w * PAGE_OCR_MAX_EDGE) / longest))},`
        : 'full'
    const input = await loadImageDirectFirst(buildRegionUrl(base, zone.ulx, zone.uly, w, h, size))
    return { input, region }
  }

  const { canvas } = await cropZone(zone, ctx)
  return { input: canvas, region }
}

/** Map a detection box from the pixels of a range's image back to the zone
 *  space of the page: scale to the range's size, then shift by its corner. */
export function regionBoxToDeclared(
  box: [number, number, number, number],
  input: { width: number; height: number },
  region: RegionImage['region'],
): [number, number, number, number] {
  const sx = input.width ? region.width / input.width : 1
  const sy = input.height ? region.height / input.height : 1
  return [region.x + box[0] * sx, region.y + box[1] * sy, box[2] * sx, box[3] * sy]
}

/**
 * The pixel space full-page OCR detections must be scaled INTO — i.e. the space
 * the document's zones live in. Priority:
 *   1. the declared `<graphic width/height>` (authoring space), else
 *   2. the IIIF image's true full size from info.json, else
 *   3. the loaded raster's natural size.
 *
 * Step 2 matters because a IIIF server may downscale `full/full` (e.g. cap at
 * 8000px) while zones are authored in the info.json full size — so the loaded
 * image's natural size is SMALLER than the zone space, and scaling detections by
 * natural→natural (factor 1) leaves them shrunk toward the top-left.
 */
export function resolveTargetSpace(
  ctx: Pick<CropContext, 'graphicWidth' | 'graphicHeight'>,
  natural: { width: number; height: number },
  iiifFull: { width: number; height: number } | null,
): { width: number; height: number } {
  const gw = parseLength(ctx.graphicWidth)
  const gh = parseLength(ctx.graphicHeight)
  if (gw && gh) return { width: gw, height: gh }
  if (iiifFull && iiifFull.width > 0 && iiifFull.height > 0) return iiifFull
  return natural
}

/** Fetch the IIIF Image API full pixel size from info.json, or null if the
 *  page image isn't IIIF / the request fails. info.json carries CORS headers
 *  even when the image responses don't, so no proxy is needed here. */
export async function fetchIIIFFullSize(
  graphicUrl: string,
  imageSources: Map<string, string>,
): Promise<{ width: number; height: number } | null> {
  try {
    const resolved = resolveImageUrl(graphicUrl, imageSources)
    const base = iiifServiceBase(resolved)
    if (!base) return null
    const res = await fetch(`${base}/info.json`)
    if (!res.ok) return null
    const json = await res.json()
    const width = Number(json.width)
    const height = Number(json.height)
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return null
    }
    return { width, height }
  } catch {
    return null
  }
}

/**
 * Produce an OCR input canvas for a single zone.
 * IIIF-backed pages fetch the region directly; everything else is canvas-cropped.
 */
export async function cropZone(zone: TEIZone, ctx: CropContext): Promise<CropResult> {
  const resolved = resolveImageUrl(ctx.graphicUrl, ctx.imageSources)
  const w = zone.lrx - zone.ulx
  const h = zone.lry - zone.uly
  if (w <= 0 || h <= 0) throw new Error('Zone has no area')

  const base = iiifServiceBase(resolved)
  if (base && (isIIIFImageApi(resolved) || /\/info\.json$/i.test(resolved))) {
    // IIIF region request — coordinates are taken to be in the service's full
    // pixel space (same as the declared graphic size for our documents).
    const regionUrl = buildRegionUrl(base, zone.ulx, zone.uly, w, h)
    const img = await loadImage(regionUrl)
    return { canvas: drawToCanvas(img, 0, 0, img.naturalWidth || w, img.naturalHeight || h, w, h), scale: { x: 1, y: 1 } }
  }

  // Plain / bundled image: load the whole thing and crop in a canvas.
  const img = await loadImage(resolved)
  const declaredW = parseLength(ctx.graphicWidth) ?? img.naturalWidth
  const declaredH = parseLength(ctx.graphicHeight) ?? img.naturalHeight
  const scaleX = declaredW ? (img.naturalWidth || declaredW) / declaredW : 1
  const scaleY = declaredH ? (img.naturalHeight || declaredH) / declaredH : 1

  const sx = zone.ulx * scaleX
  const sy = zone.uly * scaleY
  const sw = w * scaleX
  const sh = h * scaleY
  return { canvas: drawToCanvas(img, sx, sy, sw, sh, sw, sh), scale: { x: scaleX, y: scaleY } }
}

/** Crop one zone from an already-loaded page image, avoiding extra network requests. */
export function cropZoneFromImage(
  img: HTMLImageElement,
  zone: TEIZone,
  declared: { width: number; height: number },
): HTMLCanvasElement {
  const w = zone.lrx - zone.ulx
  const h = zone.lry - zone.uly
  if (w <= 0 || h <= 0) throw new Error('Zone has no area')
  const naturalW = img.naturalWidth || img.width || declared.width
  const naturalH = img.naturalHeight || img.height || declared.height
  const scaleX = declared.width ? naturalW / declared.width : 1
  const scaleY = declared.height ? naturalH / declared.height : 1
  const sx = Math.max(0, zone.ulx * scaleX)
  const sy = Math.max(0, zone.uly * scaleY)
  const sw = Math.max(1, w * scaleX)
  const sh = Math.max(1, h * scaleY)
  return drawToCanvas(img, sx, sy, sw, sh, sw, sh)
}

/** Scale a detection box from natural px back to declared graphic px. */
export function scaleBoxToDeclared(
  box: [number, number, number, number],
  natural: { width: number; height: number },
  declared: { width: number; height: number },
): [number, number, number, number] {
  const sx = natural.width ? declared.width / natural.width : 1
  const sy = natural.height ? declared.height / natural.height : 1
  return [box[0] * sx, box[1] * sy, box[2] * sx, box[3] * sy]
}

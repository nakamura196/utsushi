// Loading TEI/IIIF bundles (tei.xml + images/) without an IIIF server.
//
// A bundle is produced by TEI Scanner as a folder containing `tei.xml` and an
// `images/` subfolder. It can be opened here from two sources:
//   - a local folder, via the File System Access API (Chromium only); this
//     also allows saving the edited TEI back to the same folder.
//   - a .zip archive, which works in every browser.
// Both resolve to the same `Bundle` shape.

import JSZip from 'jszip'

const IMAGE_EXT = /\.(jpe?g|png|tiff?|webp|gif|bmp)$/i

// IIIF Image API URL: …/{region}/{size}/{rotation}/{quality}.{format}
const IIIF_IMAGE_API =
  /\/(?:full|square|(?:\d+,\d+,\d+,\d+)|(?:pct:\d+(?:\.\d+)?,\d+(?:\.\d+)?,\d+(?:\.\d+)?,\d+(?:\.\d+)?))\/(?:full|max|(?:\d+,)|(?:,\d+)|(?:pct:\d+(?:\.\d+)?)|(?:!\d+,\d+)|(?:\d+,\d+))\/(?:!?\d+(?:\.\d+)?)\/(?:default|color|gray|bitonal)\.(?:jpg|jpeg|png|tif|tiff|webp)$/i

export interface Bundle {
  /** TEI/XML text content. */
  content: string
  /** Display name for the loaded document. */
  fileName: string
  /** Map of image path → object URL. Keyed both by the path relative to the
   *  TEI file (e.g. `images/f1.png`) and by bare basename, as a fallback. */
  imageSources: Map<string, string>
  /** Directory handle, present only for folder imports — enables save-back. */
  dirHandle?: FSDirHandle
  /** Path of the TEI file inside the bundle, relative to its root. */
  teiPath?: string
}

// --- File System Access API (minimal typing) -------------------------------
// lib.dom typings for this API are inconsistent across TS versions, so the
// small slice we use is declared locally.

interface FSWritable {
  write(data: string | BufferSource | Blob): Promise<void>
  close(): Promise<void>
}
interface FSFileHandle {
  kind: 'file'
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<FSWritable>
}
export interface FSDirHandle {
  kind: 'directory'
  name: string
  values(): AsyncIterableIterator<FSFileHandle | FSDirHandle>
  getDirectoryHandle(name: string): Promise<FSDirHandle>
  getFileHandle(name: string): Promise<FSFileHandle>
}

export function isFolderPickerSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window
}

function basename(p: string): string {
  return p.split('/').pop() ?? p
}
function dirname(p: string): string {
  const i = p.lastIndexOf('/')
  return i < 0 ? '' : p.slice(0, i)
}

// Ignore archive cruft so it never shadows the real tei.xml / images.
function isJunk(path: string): boolean {
  return path.includes('__MACOSX/') || basename(path).startsWith('.')
}

// Prefer a file literally named `tei.xml`; otherwise take the first .xml.
function pickTEIFile(paths: string[]): string | undefined {
  const xs = paths.filter((p) => !isJunk(p))
  return xs.find((p) => basename(p).toLowerCase() === 'tei.xml') ?? xs[0]
}

// Key an image by its path relative to the TEI file's folder, and by basename.
function indexImage(
  map: Map<string, string>,
  imagePath: string,
  teiDir: string,
  url: string,
): void {
  if (teiDir && imagePath.startsWith(teiDir + '/')) {
    map.set(imagePath.slice(teiDir.length + 1), url)
  }
  map.set(imagePath, url)
  map.set(basename(imagePath), url)
}

async function* walk(
  dir: FSDirHandle,
  prefix: string,
): AsyncGenerator<{ path: string; handle: FSFileHandle }> {
  for await (const entry of dir.values()) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.kind === 'file') {
      yield { path, handle: entry }
    } else {
      yield* walk(entry, path)
    }
  }
}

/** Open a local folder bundle via the File System Access API. */
export async function openFolderBundle(): Promise<Bundle> {
  const picker = (
    window as unknown as { showDirectoryPicker: () => Promise<FSDirHandle> }
  ).showDirectoryPicker
  return readFolderBundle(await picker())
}

/** Read a folder bundle from its handle (picked, or dropped on the page). */
export async function readFolderBundle(dir: FSDirHandle): Promise<Bundle> {
  const xmlPaths: string[] = []
  const imageHandles: { path: string; handle: FSFileHandle }[] = []
  for await (const { path, handle } of walk(dir, '')) {
    if (isJunk(path)) continue
    const lower = path.toLowerCase()
    if (lower.endsWith('.xml')) xmlPaths.push(path)
    else if (IMAGE_EXT.test(lower)) imageHandles.push({ path, handle })
  }

  const teiPath = pickTEIFile(xmlPaths)
  if (!teiPath) throw new Error('NO_TEI_XML')
  const teiDir = dirname(teiPath)

  const imageSources = new Map<string, string>()
  for (const { path, handle } of imageHandles) {
    const url = URL.createObjectURL(await handle.getFile())
    indexImage(imageSources, path, teiDir, url)
  }

  let teiHandle = dir
  const parts = teiPath.split('/')
  for (let i = 0; i < parts.length - 1; i++) {
    teiHandle = await teiHandle.getDirectoryHandle(parts[i])
  }
  const content = await (
    await teiHandle.getFileHandle(parts[parts.length - 1])
  )
    .getFile()
    .then((f) => f.text())

  return { content, fileName: basename(teiPath), imageSources, dirHandle: dir, teiPath }
}

/** Open a .zip bundle. Works in every browser. */
export async function openZipBundle(file: File): Promise<Bundle> {
  const zip = await JSZip.loadAsync(file)
  const entries = Object.values(zip.files).filter((e) => !e.dir && !isJunk(e.name))

  const xmlPaths = entries
    .filter((e) => e.name.toLowerCase().endsWith('.xml'))
    .map((e) => e.name)
  const teiPath = pickTEIFile(xmlPaths)
  if (!teiPath) throw new Error('NO_TEI_XML')
  const teiDir = dirname(teiPath)

  const imageSources = new Map<string, string>()
  for (const entry of entries) {
    if (!IMAGE_EXT.test(entry.name.toLowerCase())) continue
    const url = URL.createObjectURL(await entry.async('blob'))
    indexImage(imageSources, entry.name, teiDir, url)
  }

  const content = await zip.files[teiPath].async('string')
  return { content, fileName: basename(teiPath), imageSources, teiPath }
}

/** Write the edited TEI back to the file the folder bundle was loaded from. */
export async function writeBundleTEI(
  dirHandle: FSDirHandle,
  teiPath: string,
  content: string,
): Promise<void> {
  const parts = teiPath.split('/')
  let dir = dirHandle
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i])
  }
  const fileHandle = await dir.getFileHandle(parts[parts.length - 1])
  const writable = await fileHandle.createWritable()
  await writable.write(content)
  await writable.close()
}

/** Resolve a `<graphic url>` against loaded bundle images, if any. */
export function resolveImageUrl(
  rawUrl: string,
  imageSources: Map<string, string>,
): string {
  if (!rawUrl) return rawUrl
  if (/^(https?:|blob:|data:)/i.test(rawUrl)) return rawUrl
  const key = rawUrl.replace(/^\.?\//, '')
  return (
    imageSources.get(key) ??
    imageSources.get(rawUrl) ??
    imageSources.get(basename(key)) ??
    rawUrl
  )
}

/**
 * Build an OpenSeadragon tile source from a `<graphic url>`.
 * - bundle / local images → a simple (non-tiled) `{ type: 'image' }` source.
 * - IIIF Image API URLs → the corresponding `info.json` tiled source.
 * - info.json / DZI descriptors → passed through as a string source.
 */
export function buildTileSource(
  rawUrl: string | undefined,
  imageSources: Map<string, string>,
): string | { type: 'image'; url: string } | undefined {
  if (!rawUrl) return undefined
  const resolved = resolveImageUrl(rawUrl, imageSources)
  if (/^(blob:|data:)/i.test(resolved)) return { type: 'image', url: resolved }
  if (IIIF_IMAGE_API.test(resolved)) return resolved.replace(IIIF_IMAGE_API, '/info.json')
  if (/\/info\.json$/i.test(resolved) || /\.dzi$/i.test(resolved)) return resolved
  if (IMAGE_EXT.test(resolved)) return { type: 'image', url: resolved }
  return resolved
}

// --- IIIF Image API helpers ------------------------------------------------
// Used by the OCR feature to crop a single zone straight from a IIIF server
// (a region request) instead of downloading the whole page and cropping in a
// <canvas>. The same `IIIF_IMAGE_API` regex that drives tile-source building
// is reused so detection stays consistent.

/** True when `url` is a IIIF Image API *request* URL
 *  (`…/{region}/{size}/{rotation}/{quality}.{format}`). */
export function isIIIFImageApi(url: string): boolean {
  return IIIF_IMAGE_API.test(url)
}

/**
 * Derive the IIIF Image API service base (the identifier URL) from either a
 * full image request URL or an `info.json` URL. Returns `null` when `url` is
 * not recognisably a IIIF Image API URL.
 *   `…/abcd/full/max/0/default.jpg` → `…/abcd`
 *   `…/abcd/info.json`              → `…/abcd`
 */
export function iiifServiceBase(url: string): string | null {
  if (IIIF_IMAGE_API.test(url)) return url.replace(IIIF_IMAGE_API, '')
  const info = url.match(/^(.*?)\/info\.json$/i)
  if (info) return info[1]
  return null
}

/**
 * Build a IIIF Image API region request URL for a pixel-space box.
 * Coordinates are in the service's full-resolution pixel space.
 *   `buildRegionUrl(base, 60, 76, 400, 34)` →
 *     `${base}/60,76,400,34/full/0/default.jpg`
 */
export function buildRegionUrl(
  base: string,
  x: number,
  y: number,
  w: number,
  h: number,
  size = 'full',
  quality = 'default',
  format = 'jpg',
): string {
  const b = base.replace(/\/$/, '')
  const region = [x, y, w, h].map((n) => Math.round(n)).join(',')
  return `${b}/${region}/${size}/0/${quality}.${format}`
}

/** Release object URLs held by a bundle's image map. */
export function revokeImageSources(imageSources: Map<string, string>): void {
  for (const url of new Set(imageSources.values())) {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url)
  }
}

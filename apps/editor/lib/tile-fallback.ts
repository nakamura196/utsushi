// A page image that looks like a IIIF Image API request (`…/full/full/0/default.jpg`) is opened as the tiled
// source `…/info.json`. A server that has the picture but no IIIF service answers that with a 404, so the viewer
// retries once with the original URL as a plain image.

export type ImageTileSource = string | { type: 'image'; url: string }

/**
 * The source to retry with after `tileSource` failed to open, or null when there is nothing to retry: the source
 * was already the plain image, or the URL was an `info.json` / descriptor the author gave on purpose.
 */
export function tileFallbackSource(originalUrl: string | undefined, tileSource: ImageTileSource | undefined): { type: 'image'; url: string } | null {
  if (!originalUrl || typeof tileSource !== 'string') return null
  if (tileSource === originalUrl) return null
  if (!/\/info\.json$/i.test(tileSource) || /\/info\.json$/i.test(originalUrl)) return null
  return { type: 'image', url: originalUrl }
}

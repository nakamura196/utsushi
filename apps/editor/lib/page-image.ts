// Browser-side helpers for adding pages: load a manifest, find an image's size,
// shrink an uploaded photo before it is committed.

import { BookFormatError, parseManifest, type ParsedManifest } from '@/lib/books'

/** Uploaded images are shrunk so the long edge is at most this (plan: no Git LFS, ~4000 px). */
export const UPLOAD_LONG_EDGE = 4000
const JPEG_QUALITY = 0.9

export async function fetchManifest(url: string): Promise<ParsedManifest> {
  let res: Response
  try {
    res = await fetch(url, { headers: { accept: 'application/ld+json, application/json' } })
  } catch {
    // Most often the holder's site does not allow other sites to read it (CORS), or its CORS header is
    // broken. Ask our own server instead (worker/src/iiif-manifest.ts); it answers only signed-in users.
    res = await fetch(`/api/iiif-manifest?url=${encodeURIComponent(url)}`).catch(() => {
      throw new BookFormatError('The manifest could not be loaded. The site may not allow it to be read from here.', {
        key: 'manifestBlocked',
      })
    })
    if (!res.ok) {
      const { error } = (await res.json().catch(() => ({}))) as { error?: string }
      if (res.status === 415) throw new BookFormatError('This address is not a IIIF manifest', { key: 'notManifest' })
      throw new BookFormatError(
        `The manifest could not be loaded${error ? ` (${error})` : ''}. The site may not allow it to be read from here.`,
        error ? { key: 'manifestBlockedDetail', values: { detail: error } } : { key: 'manifestBlocked' },
      )
    }
  }
  if (!res.ok) throw new BookFormatError(`The manifest could not be loaded (HTTP ${res.status})`, { key: 'manifestHttp', values: { status: res.status } })
  const data = await res.json().catch(() => {
    throw new BookFormatError('The manifest is not JSON', { key: 'manifestNotJson' })
  })
  const manifest = parseManifest(data)
  if (manifest.canvases.length === 0) throw new BookFormatError('The manifest has no pages with images', { key: 'manifestNoCanvases' })
  return manifest
}

/** Width and height of an image by loading it (works across sites; no CORS needed). */
export function imageSize(url: string, timeoutMs = 30_000): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const timer = setTimeout(() => {
      img.src = ''
      reject(new BookFormatError('The image took too long to load', { key: 'imageTimeout' }))
    }, timeoutMs)
    img.onload = () => {
      clearTimeout(timer)
      if (!img.naturalWidth || !img.naturalHeight) reject(new BookFormatError('The image has no size', { key: 'imageNoSize' }))
      else resolve({ width: img.naturalWidth, height: img.naturalHeight })
    }
    img.onerror = () => {
      clearTimeout(timer)
      reject(new BookFormatError('The image could not be loaded from this URL', { key: 'imageUnreachable' }))
    }
    img.src = url
  })
}

/**
 * A pasted image address → the URL to store and its size. A IIIF `info.json`
 * address becomes the full image; anything else is used as it is.
 */
export async function resolvePastedImage(input: string): Promise<{ url: string; width: number; height: number }> {
  const url = input.trim()
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error()
  } catch {
    throw new BookFormatError('Please enter an http(s) address', { key: 'notHttp' })
  }
  if (/\/info\.json(\?.*)?$/.test(url)) {
    const res = await fetch(url).catch(() => null)
    const info = res?.ok ? await res.json().catch(() => null) : null
    if (!info) throw new BookFormatError('The info.json could not be loaded', { key: 'infoUnreachable' })
    const id = String(info.id ?? info['@id'] ?? url.replace(/\/info\.json.*$/, '')).replace(/\/+$/, '')
    const v3 = String(info['@context'] ?? '').includes('image/3') || info.type === 'ImageService3'
    const width = Number(info.width)
    const height = Number(info.height)
    if (!width || !height) throw new BookFormatError('The info.json has no image size', { key: 'infoNoSize' })
    return { url: `${id}/full/${v3 ? 'max' : 'full'}/0/default.jpg`, width, height }
  }
  return { url, ...(await imageSize(url)) }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** Target size that keeps the aspect ratio and never enlarges. */
export function fitLongEdge(width: number, height: number, longEdge = UPLOAD_LONG_EDGE) {
  const scale = Math.min(1, longEdge / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** An uploaded photo as a JPEG no larger than UPLOAD_LONG_EDGE, in base64. */
export async function prepareUpload(file: File): Promise<{ base64: string; width: number; height: number; previewUrl: string }> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new BookFormatError('This file could not be read as an image', { key: 'notImageFile' })
  }
  const { width, height } = fitLongEdge(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new BookFormatError('The image could not be prepared', { key: 'imagePrepare' })
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
  if (!blob) throw new BookFormatError('The image could not be prepared', { key: 'imagePrepare' })
  return { base64: await blobToBase64(blob), width, height, previewUrl: URL.createObjectURL(blob) }
}

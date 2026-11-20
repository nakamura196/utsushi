// Same-origin fallback for reading a IIIF Presentation manifest.
//
// The browser reads manifests directly first (lib/page-image.ts). Some holders send a broken CORS
// header (e.g. `Access-Control-Allow-Origin: *, *`, seen on the Bibliothèque de Genève in 2026-11),
// and the browser then refuses the response although the manifest itself is fine. Only then does
// the app ask this endpoint.
//
// Narrower than /api/iiif-proxy on purpose: signed-in users only (checked in app.ts), a size cap,
// and the answer is re-serialised JSON of a document whose @context is IIIF Presentation, never the
// upstream bytes, so it cannot be used to relay arbitrary pages.

import { capStream, isBlockedHost } from './iiif-proxy'

export const MAX_MANIFEST_BYTES = 10 * 1024 * 1024
export const USER_AGENT = 'tei-iiif-editor (+https://tei-editor.ldas.jp)'

function jsonError(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

/** True when `@context` (a string or a list) names the IIIF Presentation API. */
export function isPresentationContext(context: unknown): boolean {
  const list = Array.isArray(context) ? context : [context]
  return list.some((c) => typeof c === 'string' && /^https?:\/\/iiif\.io\/api\/presentation\//.test(c))
}

export async function iiifManifest(request: Request): Promise<Response> {
  const target = new URL(request.url).searchParams.get('url')
  if (!target) return jsonError('Missing url parameter', 400)

  let url: URL
  try {
    url = new URL(target)
  } catch {
    return jsonError('Invalid url', 400)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return jsonError('Only http(s) URLs are allowed', 400)
  }
  if (isBlockedHost(url.hostname)) return jsonError('Host not allowed', 403)

  let upstream: Response
  try {
    upstream = await fetch(url.href, {
      // Public manifests only: never forward the user's cookies.
      redirect: 'follow',
      // Say who is asking: some holders (the BGE among them) refuse requests that do not.
      headers: { accept: 'application/ld+json, application/json', 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(20_000),
    })
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    console.log(JSON.stringify({ manifest: 'fetch-failed', host: url.hostname, reason }))
    return jsonError(`Upstream fetch failed: ${reason}`, 502)
  }
  if (!upstream.ok) {
    console.log(JSON.stringify({ manifest: 'upstream-status', host: url.hostname, status: upstream.status }))
    return jsonError(`Upstream returned ${upstream.status}`, 502)
  }

  const declared = Number(upstream.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > MAX_MANIFEST_BYTES) return jsonError('Manifest too large', 413)

  let data: unknown
  try {
    const capped = upstream.body ? new Response(upstream.body.pipeThrough(capStream(MAX_MANIFEST_BYTES))) : upstream
    data = JSON.parse(await capped.text())
  } catch (e) {
    const tooLarge = e instanceof Error && e.message === 'Image too large'
    return tooLarge ? jsonError('Manifest too large', 413) : jsonError('Upstream is not JSON', 415)
  }
  const context = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>)['@context'] : undefined
  if (!isPresentationContext(context)) {
    console.log(JSON.stringify({ manifest: 'not-iiif', host: url.hostname }))
    return jsonError('Upstream is not a IIIF manifest', 415)
  }

  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=300' },
  })
}

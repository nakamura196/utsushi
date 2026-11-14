// Same-origin image proxy for client-side OCR.
//
// OCR reads pixels back from a <canvas>, so the image must be CORS-clean.
// Many IIIF image servers send `Access-Control-Allow-Origin` on info.json but
// not on the image responses, which taints the canvas. The browser therefore
// loads cross-origin images through this endpoint (lib/ocr/crop.ts).
//
// Ported from app/api/iiif-proxy/route.ts. Differences: the body is streamed
// instead of buffered, the 40 MB cap is enforced while streaming, and failures
// are logged with the upstream host and status (the Next route returned a bare
// 502 that could not be diagnosed afterwards).

export const MAX_BYTES = 40 * 1024 * 1024

/** Block obviously-internal targets to limit SSRF. A literal host/IP check:
 *  Workers cannot reach private networks anyway, but this keeps the intent
 *  explicit and stops loopback / metadata addresses. */
export function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) {
    return true
  }
  if (h === '::1' || h === '0.0.0.0') return true
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    if (a === 0 || a === 127 || a === 10) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
  }
  if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return true
  return false
}

function jsonError(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

/** Pass bytes through, erroring the stream once more than `max` have gone by. */
export function capStream(max: number): TransformStream<Uint8Array, Uint8Array> {
  let seen = 0
  return new TransformStream({
    transform(chunk, controller) {
      seen += chunk.byteLength
      if (seen > max) {
        controller.error(new Error('Image too large'))
        return
      }
      controller.enqueue(chunk)
    },
  })
}

export async function iiifProxy(request: Request): Promise<Response> {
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
      // Public images only: never forward the user's cookies.
      redirect: 'follow',
      headers: { accept: 'image/*' },
      signal: AbortSignal.timeout(20_000),
    })
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    console.log(JSON.stringify({ proxy: 'fetch-failed', host: url.hostname, reason }))
    return jsonError(`Upstream fetch failed: ${reason}`, 502)
  }

  if (!upstream.ok) {
    console.log(JSON.stringify({ proxy: 'upstream-status', host: url.hostname, status: upstream.status }))
    return jsonError(`Upstream returned ${upstream.status}`, 502)
  }

  const contentType = upstream.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('image/')) {
    console.log(JSON.stringify({ proxy: 'not-image', host: url.hostname, contentType }))
    return jsonError('Upstream is not an image', 415)
  }

  const declared = Number(upstream.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > MAX_BYTES) return jsonError('Image too large', 413)

  const headers = new Headers({
    'content-type': contentType,
    'cache-control': 'public, max-age=86400',
  })
  // No content-length: fetch may have decoded a compressed body, so the
  // upstream length would not match what we send.
  const body = upstream.body ? upstream.body.pipeThrough(capStream(MAX_BYTES)) : null
  return new Response(body, { status: 200, headers })
}

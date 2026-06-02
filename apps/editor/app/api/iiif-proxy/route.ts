// Same-origin image proxy for client-side OCR.
//
// OCR must read pixels back from a <canvas>, so the source image has to be
// CORS-clean. Many IIIF image servers (e.g. IIPImage on img.toyobunko-lab.jp)
// send `Access-Control-Allow-Origin` on info.json but NOT on the image/region
// responses, which taints the canvas and makes OCR fail with
// "Failed to load image". Routing the fetch through this same-origin endpoint
// removes the CORS dependency: the browser loads the bytes from our own origin.
//
// Only used for cross-origin http(s) images (see lib/ocr/crop.ts); same-origin,
// blob: and data: images load directly and never hit this route.

import { NextRequest, NextResponse } from 'next/server'

export const runtime = 'nodejs'

/** Safety cap on proxied image size. */
const MAX_BYTES = 40 * 1024 * 1024 // 40MB

/** Block obviously-internal targets to limit SSRF. This is a literal host/IP
 *  check (not a substitute for network egress controls), but it stops the
 *  common cases — loopback, private ranges, and cloud metadata. */
function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '') // strip IPv6 brackets
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.internal') ||
    h.endsWith('.local')
  ) {
    return true
  }
  if (h === '::1' || h === '0.0.0.0') return true
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    if (a === 0 || a === 127 || a === 10) return true
    if (a === 169 && b === 254) return true // link-local + 169.254.169.254 metadata
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
  }
  // IPv6 unique-local (fc00::/7) and link-local (fe80::/10)
  if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return true
  return false
}

export async function GET(request: NextRequest) {
  const target = request.nextUrl.searchParams.get('url')
  if (!target) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 })
  }

  let url: URL
  try {
    url = new URL(target)
  } catch {
    return NextResponse.json({ error: 'Invalid url' }, { status: 400 })
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return NextResponse.json({ error: 'Only http(s) URLs are allowed' }, { status: 400 })
  }
  if (isBlockedHost(url.hostname)) {
    return NextResponse.json({ error: 'Host not allowed' }, { status: 403 })
  }

  let upstream: Response
  try {
    upstream = await fetch(url.href, {
      // Public images only — never forward the user's cookies/credentials.
      redirect: 'follow',
      headers: { Accept: 'image/*' },
      signal: AbortSignal.timeout(20_000),
    })
  } catch (e) {
    return NextResponse.json(
      { error: `Upstream fetch failed: ${e instanceof Error ? e.message : String(e)}` },
      { status: 502 },
    )
  }

  if (!upstream.ok) {
    return NextResponse.json({ error: `Upstream returned ${upstream.status}` }, { status: 502 })
  }

  const contentType = upstream.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('image/')) {
    return NextResponse.json({ error: 'Upstream is not an image' }, { status: 415 })
  }

  const declaredLen = Number(upstream.headers.get('content-length') ?? '')
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BYTES) {
    return NextResponse.json({ error: 'Image too large' }, { status: 413 })
  }

  const buf = await upstream.arrayBuffer()
  if (buf.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: 'Image too large' }, { status: 413 })
  }

  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400',
    },
  })
}

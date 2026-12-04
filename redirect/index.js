// Old address of Utsushi (formerly TEI/OCR Editor). Every request to
// tei-editor.ldas.jp is sent to the same path and query on utsushi.ldas.jp,
// so bookmarks and links in sent emails keep working.
// 301 for GET/HEAD; 308 for other methods so a POST is not turned into a GET.
const NEW_ORIGIN = 'https://utsushi.ldas.jp'

export default {
  fetch(request) {
    const url = new URL(request.url)
    const target = NEW_ORIGIN + url.pathname + url.search
    const status = request.method === 'GET' || request.method === 'HEAD' ? 301 : 308
    return new Response(null, { status, headers: { Location: target, 'Cache-Control': 'public, max-age=86400' } })
  },
}

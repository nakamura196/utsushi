// Tests for the tei-iiif-editor-api Worker (worker/src). They run under Node
// with no jsdom and none of the app's global mocks (the `worker` project in vitest.config.mts),
// because Node's fetch / WebCrypto / streams match the Workers runtime.

import { app, SESSION_COOKIE, STATE_COOKIE, CSRF_HEADER, safeCallbackPath, type Env } from '../src/app'
import { seal, unseal } from '../src/seal'
import { isAllowed } from '../src/gh'
import { capStream, isBlockedHost } from '../src/iiif-proxy'
import { isPresentationContext, USER_AGENT } from '../src/iiif-manifest'

/** Bytes that make it through capStream(10) from a body of `size` bytes. */
async function capTest(size: number): Promise<number> {
  const res = new Response(new Response(new Uint8Array(size)).body!.pipeThrough(capStream(10)))
  return (await res.arrayBuffer()).byteLength
}

const KEY = Buffer.alloc(32, 7).toString('base64')
const ORIGIN = 'https://tei-editor.example'
const env: Env = {
  GITHUB_CLIENT_ID: 'cid',
  GITHUB_CLIENT_SECRET: 'csecret',
  SESSION_KEY: KEY,
  APP_ORIGIN: ORIGIN,
}

const realFetch = global.fetch
afterEach(() => {
  global.fetch = realFetch
})

function req(path: string, init?: RequestInit) {
  return app.request(`${ORIGIN}${path}`, init, env)
}

async function sessionCookie(token = 'gho_secret') {
  const v = await seal(KEY, SESSION_COOKIE, { token, user: { login: 'me', name: 'Me', email: null, image: null } }, 3600)
  return `${SESSION_COOKIE}=${v}`
}

describe('seal / unseal', () => {
  it('round-trips', async () => {
    const v = await seal(KEY, 'a', { x: 1 }, 60)
    expect(await unseal(KEY, 'a', v)).toEqual({ x: 1 })
  })
  it('rejects another purpose, a tampered value, and an expired one', async () => {
    const v = await seal(KEY, 'a', { x: 1 }, 60)
    expect(await unseal(KEY, 'b', v)).toBeNull()
    const flipped = v.slice(0, -2) + (v.endsWith('AA') ? 'AB' : 'AA')
    expect(await unseal(KEY, 'a', flipped)).toBeNull()
    expect(await unseal(KEY, 'a', v, Date.now() + 61_000)).toBeNull()
    expect(await unseal(KEY, 'a', 'garbage')).toBeNull()
  })
})

describe('isAllowed', () => {
  it.each([
    ['GET', '/user'],
    ['GET', '/user/repos'],
    ['GET', '/repos/toyo-bunko/repo'],
    ['GET', '/repos/toyo-bunko/repo/branches'],
    ['GET', '/repos/toyo-bunko/repo/contents'],
    ['GET', '/repos/toyo-bunko/repo/contents/docs/a.xml'],
    ['PUT', '/repos/toyo-bunko/repo/contents/docs/a.xml'],
    ['GET', `/repos/o/r/git/trees/${'a'.repeat(40)}`],
    ['GET', '/repos/o/r/git/ref/heads/main'],
    ['GET', '/repos/o/r/git/ref/heads/feat/trial'],
    ['GET', `/repos/o/r/git/commits/${'b'.repeat(40)}`],
    ['GET', `/repos/o/r/commits/${'c'.repeat(40)}`],
    ['GET', '/repos/o/r/commits'],
    ['POST', '/repos/o/r/git/blobs'],
    ['POST', '/repos/o/r/git/trees'],
    ['POST', '/repos/o/r/git/commits'],
    ['PATCH', '/repos/o/r/git/refs/heads/main'],
    ['PATCH', '/repos/o/r/git/refs/heads/feat/trial'],
    // What Octokit actually sends: `/` inside a parameter is percent-encoded.
    ['GET', '/repos/o/r/git/ref/heads%2Fmain'],
    ['GET', '/repos/o/r/git/ref/heads%2Ffeat%2Ftrial'],
    ['PATCH', '/repos/o/r/git/refs/heads%2Fmain'],
    ['PATCH', '/repos/o/r/git/refs/heads%2Ffeat%2Ftrial'],
    ['GET', '/repos/o/r/contents/docs%2Fa.xml'],
    ['PUT', '/repos/o/r/contents/docs%2Fa.xml'],
    ['GET', '/repos/o/r/collaborators'],
  ])('allows %s %s', (m, p) => expect(isAllowed(m, p)).toBe(true))

  it.each([
    ['DELETE', '/repos/o/r'],
    ['PATCH', '/repos/o/r'],
    ['DELETE', '/repos/o/r/contents/a.xml'],
    ['GET', '/user/emails'],
    ['POST', '/user/repos'],
    ['GET', '/gists'],
    ['PUT', '/repos/o/r/collaborators/x'],
    ['GET', '/repos/o/r/contents/../../user/keys'],
    ['GET', '/repos/o/r/contents/%2e%2e/x'],
    ['PATCH', '/repos/o/r/git/refs/tags/v1'],
    ['PATCH', '/repos/o/r/git/refs/tags%2Fv1'],
    ['GET', '/repos/o/r/contents/docs%2F..%2F..%2Fuser'],
    ['GET', '/repos/o/r/contents/%2E%2E/x'],
  ])('refuses %s %s', (m, p) => expect(isAllowed(m, p)).toBe(false))
})

describe('safeCallbackPath', () => {
  it('keeps same-origin paths and drops everything else', () => {
    expect(safeCallbackPath('/ja/github?x=1', ORIGIN)).toBe('/ja/github?x=1')
    expect(safeCallbackPath(`${ORIGIN}/en/editor`, ORIGIN)).toBe('/en/editor')
    expect(safeCallbackPath('https://evil.example/', ORIGIN)).toBe('/')
    expect(safeCallbackPath('//evil.example/x', ORIGIN)).toBe('/')
    expect(safeCallbackPath(undefined, ORIGIN)).toBe('/')
  })
})

describe('/api/auth', () => {
  it('session is {} when signed out and the user only (no token) when signed in', async () => {
    expect(await (await req('/api/auth/session')).json()).toEqual({})
    const res = await req('/api/auth/session', { headers: { cookie: await sessionCookie() } })
    const body = await res.json()
    expect(body).toEqual({ user: { login: 'me', name: 'Me', email: null, image: null } })
    expect(JSON.stringify(body)).not.toContain('gho_secret')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('signin redirects to GitHub with a state that is also in a sealed cookie', async () => {
    const res = await req('/api/auth/signin?callbackUrl=%2Fja%2Fgithub')
    expect(res.status).toBe(302)
    const loc = new URL(res.headers.get('location')!)
    expect(loc.origin + loc.pathname).toBe('https://github.com/login/oauth/authorize')
    expect(loc.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback/github`)
    expect(loc.searchParams.get('scope')).toBe('repo read:user read:org')
    const setCookie = res.headers.get('set-cookie')!
    expect(setCookie).toMatch(/HttpOnly/)
    expect(setCookie).toMatch(/Secure/)
    const value = setCookie.match(new RegExp(`${STATE_COOKIE}=([^;]+)`))![1]
    const saved = await unseal<{ state: string; callbackUrl: string }>(KEY, STATE_COOKIE, value)
    expect(saved).toEqual({ state: loc.searchParams.get('state'), callbackUrl: '/ja/github' })
  })

  it('callback refuses a state that does not match the cookie', async () => {
    const value = await seal(KEY, STATE_COOKIE, { state: 's1', callbackUrl: '/' }, 600)
    const res = await req('/api/auth/callback/github?code=c&state=s2', {
      headers: { cookie: `${STATE_COOKIE}=${value}` },
    })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/?auth_error=state')
  })

  it('callback exchanges the code and sets an HttpOnly session cookie scoped to /api', async () => {
    const calls: string[] = []
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url.startsWith('https://github.com/login/oauth/access_token')) {
        return Response.json({ access_token: 'gho_new' })
      }
      return Response.json({ login: 'me', name: null, email: null, avatar_url: 'https://a/x.png' })
    }) as typeof fetch
    const value = await seal(KEY, STATE_COOKIE, { state: 's1', callbackUrl: '/ja/github' }, 600)
    const res = await req('/api/auth/callback/github?code=c&state=s1', {
      headers: { cookie: `${STATE_COOKIE}=${value}` },
    })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/ja/github')
    expect(calls).toEqual(['https://github.com/login/oauth/access_token', 'https://api.github.com/user'])
    const cookies = res.headers.getSetCookie()
    const session = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!
    expect(session).toMatch(/Path=\/api/)
    expect(session).toMatch(/HttpOnly/)
    expect(session).not.toContain('gho_new')
    const sealed = session.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))![1]
    expect(await unseal(KEY, SESSION_COOKIE, sealed)).toEqual({
      token: 'gho_new',
      user: { login: 'me', name: 'me', email: null, image: 'https://a/x.png' },
    })
  })

  it('signout needs the app origin and the CSRF header', async () => {
    expect((await req('/api/auth/signout', { method: 'POST' })).status).toBe(403)
    const res = await req('/api/auth/signout', {
      method: 'POST',
      headers: { origin: ORIGIN, [CSRF_HEADER]: '1' },
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toMatch(new RegExp(`${SESSION_COOKIE}=;`))
  })
})

describe('/api/gh pass-through', () => {
  it('401 without a session, 403 outside the allowlist', async () => {
    const r1 = await req('/api/gh/user')
    expect(r1.status).toBe(401)
    expect((await r1.json()).code).toBe('NO_SESSION')
    expect((await req('/api/gh/gists', { headers: { cookie: await sessionCookie() } })).status).toBe(403)
  })

  it('writes need the app origin and the CSRF header', async () => {
    global.fetch = vi.fn() as unknown as typeof fetch
    const res = await req('/api/gh/repos/o/r/contents/a.xml', {
      method: 'PUT',
      headers: { cookie: await sessionCookie(), origin: 'https://evil.example', [CSRF_HEADER]: '1' },
      body: '{}',
    })
    expect(res.status).toBe(403)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('adds the token, drops the browser cookie, keeps Link, and disables caching', async () => {
    let seen: { url: string; init: RequestInit } | undefined
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seen = { url: String(input), init: init! }
      return new Response('[{"id":1}]', {
        status: 200,
        headers: {
          'content-type': 'application/json',
          link: '<https://api.github.com/user/repos?page=3>; rel="last"',
          'cache-control': 'private, max-age=60',
          'set-cookie': 'gh=1',
        },
      })
    }) as typeof fetch
    const res = await req('/api/gh/user/repos?per_page=100&page=1', {
      headers: { cookie: await sessionCookie('gho_abc'), accept: 'application/vnd.github+json' },
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ id: 1 }])
    expect(seen!.url).toBe('https://api.github.com/user/repos?per_page=100&page=1')
    const h = new Headers(seen!.init.headers)
    expect(h.get('authorization')).toBe('Bearer gho_abc')
    expect(h.get('cookie')).toBeNull()
    expect(h.get('accept')).toBe('application/vnd.github+json')
    expect(res.headers.get('link')).toContain('rel="last"')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('forwards a same-origin write with its body', async () => {
    let body: string | undefined
    global.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      body = new TextDecoder().decode(init!.body as ArrayBuffer)
      return Response.json({ ok: true }, { status: 201 })
    }) as typeof fetch
    const res = await req('/api/gh/repos/o/r/git/refs/heads/main', {
      method: 'PATCH',
      headers: { cookie: await sessionCookie(), origin: ORIGIN, [CSRF_HEADER]: '1', 'content-type': 'application/json' },
      body: '{"sha":"x","force":true}',
    })
    expect(res.status).toBe(201)
    expect(body).toBe('{"sha":"x","force":true}')
  })
})

describe('/api/iiif-proxy', () => {
  it('refuses bad input and internal hosts', async () => {
    expect((await req('/api/iiif-proxy')).status).toBe(400)
    expect((await req('/api/iiif-proxy?url=ftp%3A%2F%2Fx')).status).toBe(400)
    expect((await req(`/api/iiif-proxy?url=${encodeURIComponent('http://169.254.169.254/x')}`)).status).toBe(403)
    expect(isBlockedHost('[::1]')).toBe(true)
    expect(isBlockedHost('img.toyobunko-lab.jp')).toBe(false)
  })

  it('streams an image through with a day of caching', async () => {
    global.fetch = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } })) as unknown as typeof fetch
    const res = await req(`/api/iiif-proxy?url=${encodeURIComponent('https://img.example/a.jpg')}`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
    expect(res.headers.get('cache-control')).toBe('public, max-age=86400')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('reports upstream failures as 502 and non-images as 415', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    global.fetch = vi.fn(async () => new Response('no', { status: 403 })) as unknown as typeof fetch
    expect((await req(`/api/iiif-proxy?url=${encodeURIComponent('https://img.example/a.jpg')}`)).status).toBe(502)
    global.fetch = vi.fn(async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch
    expect((await req(`/api/iiif-proxy?url=${encodeURIComponent('https://img.example/a.jpg')}`)).status).toBe(415)
  })

  it('cuts a body that grows past the cap while streaming', async () => {
    await expect(capTest(11)).rejects.toThrow('Image too large')
    await expect(capTest(10)).resolves.toBe(10)
  })
})

describe('/api/iiif-manifest', () => {
  const url = (u: string) => `/api/iiif-manifest?url=${encodeURIComponent(u)}`
  const manifest = { '@context': 'http://iiif.io/api/presentation/2/context.json', '@id': 'https://lib.example/m', label: 'Ms. 1' }
  const signedIn = async () => ({ headers: { cookie: await sessionCookie() } })

  it('answers signed-in users only', async () => {
    global.fetch = vi.fn(async () => Response.json(manifest)) as unknown as typeof fetch
    expect((await req(url('https://lib.example/m'))).status).toBe(401)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('refuses bad input and internal hosts', async () => {
    const init = await signedIn()
    expect((await req('/api/iiif-manifest', init)).status).toBe(400)
    expect((await req(url('ftp://x'), init)).status).toBe(400)
    expect((await req(url('http://169.254.169.254/x'), init)).status).toBe(403)
  })

  it('passes a IIIF manifest through as JSON, without the upstream headers', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(manifest, { headers: { 'access-control-allow-origin': '*, *', 'set-cookie': 'a=b' } }),
    )
    global.fetch = fetchMock as unknown as typeof fetch
    const res = await req(url('https://lib.example/m'), await signedIn())
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/json')
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(await res.json()).toEqual(manifest)
    // The user's cookie never goes to the holder.
    const sent = new Headers((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers)
    expect(sent.get('cookie')).toBeNull()
    expect(sent.get('user-agent')).toBe(USER_AGENT)
  })

  it('refuses anything that is not a IIIF manifest', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const init = await signedIn()
    global.fetch = vi.fn(async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch
    expect((await req(url('https://lib.example/m'), init)).status).toBe(415)
    global.fetch = vi.fn(async () => Response.json({ hello: 'world' })) as unknown as typeof fetch
    expect((await req(url('https://lib.example/m'), init)).status).toBe(415)
    global.fetch = vi.fn(async () => new Response('no', { status: 404 })) as unknown as typeof fetch
    expect((await req(url('https://lib.example/m'), init)).status).toBe(502)
  })

  it('recognises Presentation 2 and 3 contexts', () => {
    expect(isPresentationContext('http://iiif.io/api/presentation/3/context.json')).toBe(true)
    expect(isPresentationContext(['http://www.w3.org/ns/anno.jsonld', 'http://iiif.io/api/presentation/3/context.json'])).toBe(true)
    expect(isPresentationContext('http://iiif.io/api/image/3/context.json')).toBe(false)
    expect(isPresentationContext(undefined)).toBe(false)
  })
})

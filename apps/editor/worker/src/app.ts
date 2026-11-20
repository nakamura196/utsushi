// tei-iiif-editor-api: the server-side parts of the editor, as one small Worker.
//
//   /api/auth/*        GitHub OAuth login; the token is kept in an encrypted,
//                      HttpOnly cookie and never reaches page JavaScript
//   /api/gh/*          pass-through to api.github.com with that token
//   /api/iiif-proxy    same-origin image fetch for OCR crops
//   /api/iiif-manifest same-origin manifest fetch, when the holder's CORS header is broken (signed in)
//
// See docs/plans/vite-spa.md (Stage 1).

import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { seal, unseal } from './seal'
import { isAllowed, passThrough } from './gh'
import { iiifProxy } from './iiif-proxy'
import { iiifManifest } from './iiif-manifest'

export interface Env {
  GITHUB_CLIENT_ID: string
  GITHUB_CLIENT_SECRET: string
  /** 32 random bytes, base64. Rotating it logs everyone out. */
  SESSION_KEY: string
  /** e.g. https://tei-editor.ldas.jp (no trailing slash). */
  APP_ORIGIN: string
}

export interface SessionUser {
  login: string
  name: string | null
  email: string | null
  image: string | null
}

interface Session {
  token: string
  user: SessionUser
}

interface OAuthState {
  state: string
  callbackUrl: string
}

export const SESSION_COOKIE = 'tie_session'
export const STATE_COOKIE = 'tie_oauth_state'
const SESSION_MAX_AGE = 30 * 24 * 60 * 60 // same as next-auth's default
const STATE_MAX_AGE = 10 * 60
const SCOPE = 'repo read:user read:org'
/** Header the app sends on writes. A cross-site form cannot set it. */
export const CSRF_HEADER = 'x-tei-editor'

const CALLBACK_PATH = '/api/auth/callback/github'

/** Only same-origin paths; anything else falls back to the home page. */
export function safeCallbackPath(value: string | undefined, appOrigin: string): string {
  if (!value) return '/'
  try {
    const u = new URL(value, appOrigin)
    if (u.origin !== appOrigin) return '/'
    return `${u.pathname}${u.search}${u.hash}`
  } catch {
    return '/'
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

function isSameOriginWrite(req: Request, appOrigin: string): boolean {
  return req.headers.get('origin') === appOrigin && req.headers.get(CSRF_HEADER) === '1'
}

function readSession(env: Env, cookie: string | undefined) {
  return unseal<Session>(env.SESSION_KEY, SESSION_COOKIE, cookie)
}

const cookieBase = { httpOnly: true, secure: true, sameSite: 'Lax' as const }

export const app = new Hono<{ Bindings: Env }>()

// --- auth -------------------------------------------------------------------

const signin = async (c: import('hono').Context<{ Bindings: Env }>) => {
  const callbackUrl = safeCallbackPath(c.req.query('callbackUrl'), c.env.APP_ORIGIN)
  const state = crypto.randomUUID()
  setCookie(
    c,
    STATE_COOKIE,
    await seal(c.env.SESSION_KEY, STATE_COOKIE, { state, callbackUrl } satisfies OAuthState, STATE_MAX_AGE),
    { ...cookieBase, path: '/api/auth', maxAge: STATE_MAX_AGE },
  )
  const authorize = new URL('https://github.com/login/oauth/authorize')
  authorize.searchParams.set('client_id', c.env.GITHUB_CLIENT_ID)
  authorize.searchParams.set('redirect_uri', `${c.env.APP_ORIGIN}${CALLBACK_PATH}`)
  authorize.searchParams.set('scope', SCOPE)
  authorize.searchParams.set('state', state)
  authorize.searchParams.set('prompt', 'consent')
  return c.redirect(authorize.href, 302)
}
app.get('/api/auth/signin', signin)
// next-auth's path, in case a page from before the switch is still open.
app.get('/api/auth/signin/github', signin)

app.get(CALLBACK_PATH, async (c) => {
  const saved = await unseal<OAuthState>(c.env.SESSION_KEY, STATE_COOKIE, getCookie(c, STATE_COOKIE))
  deleteCookie(c, STATE_COOKIE, { ...cookieBase, path: '/api/auth' })
  const code = c.req.query('code')
  if (!saved || !code || c.req.query('state') !== saved.state) {
    return c.redirect('/?auth_error=state', 302)
  }

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({
      client_id: c.env.GITHUB_CLIENT_ID,
      client_secret: c.env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${c.env.APP_ORIGIN}${CALLBACK_PATH}`,
    }),
  })
  const tokenBody = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error?: string }
  if (!tokenBody.access_token) {
    console.log(JSON.stringify({ auth: 'token-exchange-failed', status: tokenRes.status, error: tokenBody.error }))
    return c.redirect('/?auth_error=token', 302)
  }

  const userRes = await fetch('https://api.github.com/user', {
    headers: {
      authorization: `Bearer ${tokenBody.access_token}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'tei-iiif-editor-api',
    },
  })
  if (!userRes.ok) {
    console.log(JSON.stringify({ auth: 'user-fetch-failed', status: userRes.status }))
    return c.redirect('/?auth_error=user', 302)
  }
  const u = (await userRes.json()) as { login: string; name: string | null; email: string | null; avatar_url: string | null }
  const session: Session = {
    token: tokenBody.access_token,
    user: { login: u.login, name: u.name ?? u.login, email: u.email, image: u.avatar_url },
  }
  setCookie(c, SESSION_COOKIE, await seal(c.env.SESSION_KEY, SESSION_COOKIE, session, SESSION_MAX_AGE), {
    ...cookieBase,
    path: '/api',
    maxAge: SESSION_MAX_AGE,
  })
  return c.redirect(saved.callbackUrl, 302)
})

app.get('/api/auth/session', async (c) => {
  const session = await readSession(c.env, getCookie(c, SESSION_COOKIE))
  // Same shape as next-auth's /api/auth/session: `{}` when signed out.
  return json(session ? { user: session.user } : {})
})

app.post('/api/auth/signout', (c) => {
  if (!isSameOriginWrite(c.req.raw, c.env.APP_ORIGIN)) return json({ error: 'Forbidden' }, 403)
  deleteCookie(c, SESSION_COOKIE, { ...cookieBase, path: '/api' })
  // c.json, not json(): a fresh Response would drop the cookie set on c.
  c.header('cache-control', 'no-store')
  return c.json({ ok: true })
})

// --- GitHub pass-through ----------------------------------------------------

app.all('/api/gh/*', async (c) => {
  const url = new URL(c.req.url)
  const path = url.pathname.slice('/api/gh'.length)
  const method = c.req.method
  if (!isAllowed(method, path)) {
    return json({ error: 'Not allowed', method, path }, 403)
  }
  if (method !== 'GET' && !isSameOriginWrite(c.req.raw, c.env.APP_ORIGIN)) {
    return json({ error: 'Forbidden' }, 403)
  }
  const session = await readSession(c.env, getCookie(c, SESSION_COOKIE))
  if (!session) {
    return json({ error: 'Not signed in', code: 'NO_SESSION' }, 401)
  }
  return passThrough(c.req.raw, path, url.search, session.token)
})

// --- image proxy ------------------------------------------------------------

app.get('/api/iiif-proxy', (c) => iiifProxy(c.req.raw))

// --- manifest fallback --------------------------------------------------------

app.get('/api/iiif-manifest', async (c) => {
  // Signed-in users only: adding pages needs a session anyway, and it keeps this from being an open relay.
  const session = await readSession(c.env, getCookie(c, SESSION_COOKIE))
  if (!session) return json({ error: 'Not signed in', code: 'NO_SESSION' }, 401)
  return iiifManifest(c.req.raw)
})

app.notFound(() => json({ error: 'Not found' }, 404))
app.onError((err) => {
  console.log(JSON.stringify({ error: err.message }))
  return json({ error: 'Internal error' }, 500)
})


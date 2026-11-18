# Plan: Next.js → Vite SPA + one small Cloudflare Worker

Status: Stage 0 and Stage 1 done (Stage 1 merged as PR #69 on 2026-11-14 and running in
production); Stage 2 next. Drafted 2026-11-13. Decided in the Studio consolidation discussion: tei-iiif-editor stays an
independent app, but becomes a static SPA (Vite + React) plus a small Worker for the parts that need a server.

## Where we are

- Production (`tei-editor.ldas.jp`) runs on Cloudflare Workers through OpenNext (PR #67, merged) after the
  Vercel Hobby team was paused. Every page render goes through the ~1.8 MiB (gz) OpenNext Worker.
- Since 2026-11-14 (PR #69, merged) sign-in, GitHub calls and the image proxy go through the separate API
  Worker `tei-iiif-editor-api`. The table below describes the state before Stage 1.
- OCR models are not in the bundle; they load from Hugging Face (`NEXT_PUBLIC_OCR_MODEL_BASE`).
  `onnxruntime-web` loads from jsDelivr at runtime.
- No database. TEI lives in GitHub repos or local folders/zip.

## Server-side pieces today (all of them)

| # | Where | What it does | After the move |
|---|---|---|---|
| 1 | `app/api/auth/[...nextauth]` + `lib/auth.ts` | GitHub OAuth App login (scope `repo read:user read:org`), JWT session cookie | Worker: `/api/auth/*` |
| 2 | `app/api/github/repos` | list repos (100/page) | browser, via `/api/gh` pass-through |
| 3 | `app/api/github/search` | recursive tree, filter by name/ext, top 100 | browser, via `/api/gh` |
| 4 | `app/api/github/files` (GET, PUT) | list dir / read file / create-or-update file | browser, via `/api/gh` |
| 5 | `app/api/github/files-v2` (GET, POST) | paged listing (tree API fallback), read blob, bundle a dir | browser, via `/api/gh` |
| 6 | `app/api/iiif-proxy` | same-origin image fetch so OCR crops keep the canvas clean (blocklist of private hosts, 40 MB cap) | Worker: `/api/iiif-proxy` |
| 7 | `app/tei/[owner]/[repo]/[...path]` `generateMetadata` | per-file OGP title (unauthenticated GitHub fetch), then redirect to `/editor?gh_…` | client-side redirect; static OGP only |
| 8 | `middleware.ts` (next-intl) | `/` → `/en` or `/ja` | client-side |

Non-obvious facts found while reading:

- **The GitHub token is already readable by page JavaScript.** The `session` callback copies
  `accessToken` into the session, and `/api/auth/session` returns it. Moving the token into the Worker is
  therefore a strict improvement, not a trade-off against the status quo.
- `lib/github-squash-save.ts` uses the Git Data API including a **forced `updateRef`**. The pass-through
  allowlist must include `PATCH /repos/{o}/{r}/git/refs/*`.
- `packages/storage-github` is not imported by the app (dead code).
- `apps/editor/coverage/` is committed. Remove it in the cleanup.
- The OAuth callback path is `/api/auth/callback/github`. Keeping that path in the Worker means
  **no change to the GitHub OAuth App settings**.

## Decision: where the GitHub token lives

**Recommended: the Worker holds it; the browser never sees it.**

- After the OAuth code exchange, the Worker stores the token in an AES-GCM-encrypted cookie
  (`HttpOnly; Secure; SameSite=Lax; Path=/api`). Key = Worker secret, value kept in 1Password.
- `/api/gh/*` is a **thin pass-through** to `api.github.com`: decrypt the cookie, add `Authorization`,
  stream the response back. No JSON parsing in the Worker, so CPU stays far below 10 ms even for big trees.
- All app logic (repo list, search filter, bundling, squash-save) moves to the browser. Octokit runs in the
  browser with `baseUrl: '/api/gh'` and no auth, so `lib/github-tree-api.ts` and `lib/github-squash-save.ts`
  change very little.
- Method+path allowlist on `/api/gh` (only what the app uses: `GET /user`, `GET /user/repos`,
  `GET /repos/{o}/{r}`, `contents`, `git/trees`, `git/blobs`, `git/refs`, `git/commits`, `commits`;
  `PUT contents`; `POST git/trees|commits`; `PATCH git/refs`). Writes require `Origin` = app origin and a custom
  header (CSRF).

Rejected: token in `localStorage`/JS memory with direct calls to `api.github.com` (smallest Worker, but an XSS
steals a `repo`-scoped token for later use). Rejected for now: switching to a GitHub App with per-repo
installation (narrower scope, but changes the login flow for every user; revisit when the repo goes public).

Residual risk, stated honestly: an XSS can still act through `/api/gh` while the page is open. It cannot take
the token away.

## Target layout

```
apps/editor/          Vite + React SPA (react-router, use-intl)
apps/editor/worker/   Hono Worker: /api/auth/*, /api/gh/*, /api/iiif-proxy
wrangler.jsonc        one Worker: assets = SPA dist, run_worker_first = ["/api/*"],
                      not_found_handling = "single-page-application"
```

One Worker for both (fewer things to deploy). Static files are served without running the Worker.

## Stages

Each stage is one PR, goes to production on its own, and can be rolled back alone.

### Stage 0 — settle the base (done)

- Merge PR #67 (production runs from it; until it is merged, a deploy from `main` would drop it).
- Baseline: `wrangler tail tei-iiif-editor --format json` for a working session; record CPU per route in
  `docs/notes/vite-spa.md` (experiment note).

### Stage 1 — Worker for auth, GitHub, proxy (frontend still Next) (done, PR #69)

- New Hono Worker `tei-iiif-editor-api` on three routes: `tei-editor.ldas.jp/api/auth/*`, `/api/gh/*`,
  `/api/iiif-proxy*` (routes win over the custom domain; proven on Studio). Not `/api/*`, so the old Next
  routes under `/api/github/*` stay reachable as a fallback.
- Endpoints: `/api/auth/signin`, `/api/auth/callback/github` (state cookie checked), `/api/auth/session`
  (returns `{ user }` only), `/api/auth/signout`, `/api/gh/*`, `/api/iiif-proxy`.
- iiif-proxy: keep the blocklist; **stream** the body instead of `arrayBuffer()`; enforce the 40 MB cap with a
  counting stream; `Cache-Control` as today. Consider porting Studio's `workers/img-proxy/src/core.ts`
  tests. Do not share Studio's deployment (its allowlist of hosts does not fit arbitrary IIIF manifests).
- Client: replace `next-auth/react` (9 imports) with a small `useSession/signIn/signOut` module; move the
  logic of routes 2–5 into browser code using Octokit with `baseUrl: '/api/gh'`.
- Secrets: GitHub OAuth client id/secret (existing 1Password item) → `wrangler secret put` via `op read`.
  The cookie key `SESSION_KEY` is generated at deploy time (`openssl rand -base64 32 | wrangler secret put`)
  and not stored: losing it only signs everyone out. The OAuth App already accepts
  `https://tei-editor.ldas.jp/api/auth/callback/github` (the next-auth login in production sends the same
  client id and redirect_uri; checked 2026-11-13).
- Everyone is logged out once at cutover (new cookie).
- Done when: login, repo list, search, open, save, squash-save, OCR crop through proxy all work in production;
  Worker CPU per request recorded.

### Stage 2 — frontend to Vite

Do a half-day spike first on the two risky parts: (a) `@nakamura196/ndl-koten-ocr-web` + wasm/onnx under Vite
(`ort` is loaded from CDN as a global today; the webpack `IgnorePlugin` for `ocr.worker.ts` needs a Vite
equivalent), (b) Annotorious/OpenSeadragon under Vite.

- Routes (react-router): `/:locale` (home), `/:locale/editor`, `/github`, `/simple`, `/help`,
  `/documentation`, `/news`; `/tei/:owner/:repo/*` → client redirect to the editor; `/` → `/en` or `/ja` by
  `navigator.language`. Drop `home-test` and `test-simple`.
- `next-intl` (28 imports) → `use-intl` (same `useTranslations` API; messages imported per locale).
- `next/navigation` (7) → react-router hooks. `next-themes` → keep if it works without Next, otherwise a
  20-line hook.
- Per-file OGP (piece 7) is dropped; static OGP in `index.html`.
- Tests: Jest with `next/jest` goes away → Vitest; remove the `next*` mocks. All existing tests must pass.
- Playwright e2e against `vite preview` + `wrangler dev`.
- Merge the API Worker into the assets Worker (`run_worker_first: ["/api/*"]`), remove the OpenNext Worker.
- Done when: e2e passes; production smoke test of every route in both locales; no Worker invocation for
  page loads (check `wrangler tail`).

### Stage 3 — cleanup

- Remove Next, next-auth, OpenNext, `packages/storage-github`, committed `coverage/`.
- Update `CLAUDE.md`, `README.md`, `docs/DEVELOPMENT.md`, and **`CONTRIBUTING.md`** (used by a co-maintainer;
  tell them what changed in the dev commands).
- Close the experiment note with before/after CPU numbers.

## Out of scope here

- Shared OCR package with Studio / anno (separate task).
- Making the repo public (after the consolidation; gitleaks over full history first).

## Rollback

- Stage 1: the browser code changed too, so removing the routes alone is not enough. Remove the three
  routes and redeploy the previous OpenNext build (`cf:deploy` from `c92020e`); the Next routes are kept
  until stage 2.
- Stage 2: redeploy the last OpenNext build (`cf:deploy` from the stage-1 commit).

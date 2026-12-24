# Experiment note: moving tei-iiif-editor to a Vite SPA

Plan: [`docs/plans/vite-spa.md`](../plans/vite-spa.md). Entries are dated and appended; earlier entries are not
rewritten (corrections get a new dated entry).

## 2026-11-13 — Stage 0: base settled, CPU baseline on the OpenNext Worker

### Base

- PR #67 (OpenNext on Cloudflare Workers) squash-merged to `main` as `c92020e`. Production was already deployed
  from that branch, so the merge changed nothing in production. There is no deploy workflow; deploys are manual
  (`pnpm cf:deploy` in `apps/editor`).
- Before merging, CI failed at `pnpm audit --audit-level=high`: 5 high findings, all brought in by PR #67 itself
  and all build-time only:
  - `undici@7.29.1` (4 advisories, patched in 7.30.1) via `@opennextjs/cloudflare > wrangler@4.148.0 > miniflare`
  - `glob@10.3.3` (GHSA command injection in the CLI, patched in 10.5.0) via
    `@opennextjs/aws > @node-minify/core@9.0.2`
  - Fixed with two `pnpm.overrides` (`undici@>=7.0.0 <7.30.1` → 7.30.1, `glob@>=10.2.0 <10.5.0` → 10.5.0),
    commit `d6ade13`. undici 7.30.1 was published 2026-10-15, so it is outside the cooldown window. High findings: 0
    after the fix (10 moderate, 2 low remain).
- GitHub credentials for Stage 1: option (a), the Worker holds the GitHub token, is decided.

### How the baseline was measured

- `wrangler tail tei-iiif-editor --format json`, piped through a filter that keeps only method, path, status,
  outcome, `cpuTime`, `wallTime`, exceptions, Worker log lines, and, for `/api/iiif-proxy`, the image host.
  Request headers (cookies, session JWT) were dropped before writing to disk.
- Traffic: (1) public pages in both locales, 3 rounds each, fetched with `curl` (no session); (2) two logged-in
  working sessions in a browser (19:14–19:15 and 19:18–19:19 local time): login, repo list, file browsing,
  open a file, two saves. Toyo Bunko staff traffic would also appear, but none showed up in the window.
- 135 Worker invocations in total (one deliberate `example.org` proxy test excluded). Requests for `/_next/*`
  static files never invoked the Worker; they are served from Workers static assets.

### Results (CPU in ms per invocation)

| Route | n | CPU median | CPU p90 | CPU max | n > 10 ms | wall median |
|---|---|---|---|---|---|---|
| Page loads (`/:locale`, `/:locale/{editor,github,help,documentation,news,simple}`) | 86 | 20 | 126 | 543 | 72 | 22 |
| `GET /api/github/files` | 19 | 8 | 28 | 56 | 6 | 212 |
| `/api/auth/*` (session, csrf, signin, callback, signout, providers) | 14 | 17 | 63 | 68 | 10 | 26 |
| `GET /api/github/repos` (one per page of 100 repos) | 11 | 37 | 67 | 70 | 10 | 1990 |
| `PUT /api/github/files` (save) | 2 | 20 | 20 | 20 | 2 | 2582 |
| `GET /api/iiif-proxy` | 1 | 8 | 8 | 8 | 0 | 228 |
| `GET /` (locale redirect) | 2 | 2 | 3 | 3 | 0 | 2 |
| **All** | 135 | 19 | 86 | 543 | 100 | |

Per locale page (session 1 alone): median 14 (`/simple`) to 35 (`/editor`); the 543 ms maximum was the first
request after the tail started (`/ja`, likely a cold start).

Observations:

- 100 of 135 invocations (74%) exceed the Workers Free 10 ms CPU limit. Page loads are the bulk: 86 of 135
  invocations, 72 of them over the limit. They are pure SSR of pages whose content is client-side anyway. This is
  the cost Stage 2 removes (no Worker invocation for page loads).
- The API routes that Stage 1 moves are lighter but still mostly over 10 ms: repo listing median 37, auth median
  17, save 20. `GET /api/github/files` is the only one usually under (median 8). The Next/NextAuth runtime
  probably accounts for much of this; Stage 1 should show how much a Hono Worker saves on the same work.
- Wall time of the GitHub routes is dominated by GitHub itself (repos ~2 s per page, save ~2.5 s), not CPU.

### Not measured yet

- `GET /api/github/search` and a successful `GET /api/iiif-proxy`: neither reached the Worker in either session.
- The one real proxy call (session 1, 19:15:44) returned **502** after 228 ms wall: either the upstream fetch
  threw or the image server answered with a non-2xx status (`app/api/iiif-proxy/route.ts` lines 69–83). The
  image host was not recorded (the filter did not keep it then). Cross-origin images always go through this
  proxy (`lib/ocr/crop.ts`, `toLoadableUrl`), so OCR on such an image fails when the proxy does. To check before
  Stage 1, because the proxy is rewritten there.

## 2026-11-13 — Stage 1: API Worker written, not deployed

Code is in the `feat/vite-spa` worktree, uncommitted.

### What was built

- `apps/editor/worker/` — Hono Worker `tei-iiif-editor-api` (hono 4.13.14, pinned; published 2026-10-25).
  `src/app.ts` (routes), `src/seal.ts` (AES-GCM cookies, cookie name bound as additional data),
  `src/gh.ts` (method+path allowlist, pass-through), `src/iiif-proxy.ts` (streamed, 40 MB cap while streaming,
  failures logged with host and status).
- Routes are three path patterns, not `/api/*`: `/api/auth/*`, `/api/gh/*`, `/api/iiif-proxy*`. With `/api/*`, the
  old `/api/github/*` Next routes would be shadowed during the cutover and could not serve as a fallback.
- Session cookie `tie_session` (HttpOnly, Secure, SameSite=Lax, Path=/api, 30 days) holds `{token, user}`.
  `/api/auth/session` returns `{ user }` only. Writes (`/api/gh` non-GET, signout) need `Origin` = `APP_ORIGIN`
  and header `x-tei-editor: 1`.
- Client: `lib/session.tsx` replaces `next-auth/react` (same names: `useSession`, `signIn`, `signOut`).
  `lib/github-routes.ts` runs the old `/api/github/{repos,search,files}` logic in the browser through Octokit
  with `baseUrl: <origin>/api/gh`; `fetchGitHubAPI` dispatches `/api/github/*` there, so call sites only had
  `fetch` → `fetchGitHubAPI`. `files-v2` was not ported (only `lib/github-client-example.tsx` uses it).
- Pass-through sets `Cache-Control: no-store` (GitHub sends `private, max-age=60`; a cached blob SHA right after a
  save would make the next save conflict).

### Non-obvious facts found

- **workerd refuses an entry module with named exports that are not handlers** ("Incorrect type for map entry
  'CSRF_HEADER'"). Jest (Node) did not catch it; only `wrangler dev` did. Entry `src/index.ts` now has only
  `export default app`.
- In Hono, returning a fresh `new Response()` drops cookies set with `setCookie(c, …)`; use `c.json` /
  `c.redirect`. A unit test caught this on signout.
- The app's `jest.setup.js` replaces global `crypto`, `Request`, `Response`, so Worker tests need their own config
  (`worker/jest.config.js`, Node environment). `pnpm test` now runs both.
- `wrangler dev` started from a non-interactive shell exits at once (`ERR_IPC_CHANNEL_CLOSED`) unless
  `--show-interactive-dev-session=false` is passed.
- GitHub `getRef` is `GET /git/ref/heads/…` (singular), `updateRef` is `PATCH /git/refs/heads/…` (plural).

### Checked

- Worker unit tests 39/39; app tests 236/236; `tsc` and lint clean.
- Locally through `next dev` rewrites → `wrangler dev`: session `{}`, `/api/gh/user` 401 `NO_SESSION`,
  `/api/gh/gists` 403, proxy to 127.0.0.1 403, signin 302 to GitHub with the right `redirect_uri`, `/ja/github` 200.

### Not checked yet

- A real OAuth round trip and real GitHub calls through `/api/gh` (no localhost OAuth App; the 1Password item
  `TEI-IIIF Editor GitHub OAuth` still lists the old vercel.app callback, so the registered callback URL must be
  checked in GitHub settings before deploy).
- Worker CPU per request in production.

## 2026-11-13 — Stage 1: OAuth callback and cookie key settled

- The OAuth callback needs no change. Production next-auth sign-in (`POST /api/auth/signin/github`) answers
  with client id `Ov23lil5JMoGeYHADKvi` and redirect_uri `https://tei-editor.ldas.jp/api/auth/callback/github`,
  which is exactly what the API Worker sends. Staff sign in daily, so GitHub accepts it. The `callback_url`
  text in the 1Password item (vercel.app) is stale; it is not used anywhere.
- Probing `github.com/login/oauth/authorize` with a wrong redirect_uri while signed out does not tell you
  anything: GitHub redirects to its login page first in both cases.
- `SESSION_KEY` is not stored in 1Password. It is generated and piped straight into `wrangler secret put`.
  Losing it only signs everyone out once.
- `pnpm dev:api` now makes a throwaway key per run and uses placeholder OAuth credentials. A GitHub OAuth App
  allows one callback host, so real local sign-in needs a separate dev OAuth App (then run it under
  `op run --env-file=<refs> -- pnpm dev:api`; the script keeps env values that are already set).

## 2026-11-14 — Stage 1 deployed, saves failed, rolled back

- Deployed 02:54 UTC: `tei-iiif-editor-api` (version 9c857f4f, secrets passed with `wrangler deploy --secrets-file`
  so the routes never ran without secrets) and the OpenNext build of 70d633d (1384e470).
  `cf:build` needs `NEXT_PUBLIC_OCR_MODEL_BASE=https://huggingface.co/nakamura196/ndl-koten-ocr-web-models/resolve/main/`
  (the value the previous production build used).
- Worked in production: GitHub sign-in round trip, session, repository list (10 pages), repo search,
  folder listing, opening `docs/test.xml`, page image.
- Saving failed (test repo `nakamura196/tei-iiif-editor-squash-test`), two bugs:
  1. Squash-save calls `GET /git/ref/heads%2Fmain`. Octokit encodes the `/` in the ref, so the allowlist
     pattern `git/ref/heads/.+` does not match → 403 `Not allowed`. The `PATCH git/refs/heads/...` rule has
     the same problem.
  2. The fallback normal save (`PUT /contents/docs%2Ftest.xml`) reached the Worker **without** the
     `x-tei-editor` header (Origin was present), so the CSRF check returned 403. The Octokit instance used
     for saving does not carry the default header from `lib/github-routes.ts`.
  Local checks missed both because no real GitHub calls ran locally (unit tests use unencoded paths).
- Rolled back 03:00 UTC: `wrangler rollback c2f5289d` for `tei-iiif-editor`, then `wrangler delete
  tei-iiif-editor-api` (removes its three routes). next-auth answers again and a save from the editor made
  commit 9c93000 in the test repo. Only our own IP hit the API Worker during the 6 minutes.
- CPU per request on the API Worker (wrangler tail, 25 requests): every route 0–3 ms
  (`user/repos` max 3 ms, OAuth callback 2 ms, contents 1 ms).
- Before the next attempt: decode the path (or match `%2F`) in the allowlist and add tests with
  Octokit-encoded paths; make every write path send the CSRF header (test through the real Octokit
  instances, not hand-built requests); exercise save and squash-save against `wrangler dev` with a real
  token (dev OAuth App, or a fine-grained token on the test repo) before deploying.

## 2026-11-14 — Both save bugs fixed, save and squash-save pass against real GitHub

- Bug 1 (allowlist): `isAllowed` now matches on the path with `%2F` decoded; the raw path is still what is
  forwarded (GitHub accepts it). The dot-segment check runs on the decoded path, so `docs%2F..%2F..` is refused.
- Bug 2 (CSRF header): `@octokit/core` builds its default headers from `userAgent` only; a `headers`
  constructor option is silently dropped. The header is now set inside the `request.fetch` wrapper of
  `browserOctokit()`, so every request carries it.
- New test `worker/test/save-through-octokit.test.ts`: the real `browserOctokit()` instance and
  `handleGitHubRoute` run squash-save, normal save and the fallback against a fake GitHub that applies the
  Worker's own `isAllowed` and CSRF rule. On the old code 6 tests fail; on the fix all pass. It lives in the
  Worker suite (Node environment) because the app's `jest.setup.js` needs jsdom and replaces `Response`.
  Octokit is ESM-only, so `worker/jest.config.js` now lets SWC transform `@octokit/*` and its deps
  (next/jest puts its own ignore rules first, so the config replaces `transformIgnorePatterns` after build).
- Pitfall in the fake: a head commit stamped `new Date()` at response time is a few ms *after* the save's
  `now`, so its age is negative and squash refuses. Not a production issue (GitHub's clock is in the past).
- Real check: `pnpm smoke:api` (`worker/scripts/smoke.zsh`) starts `wrangler dev` with a throwaway
  SESSION_KEY, seals the `gh auth token` into a session cookie the way the OAuth callback does, and runs
  `worker/test/real-github.smoke.ts` (normal save, then squash-save with the same message) on
  `nakamura196/tei-iiif-editor-squash-test`. Result: first commit c16ecc6 was replaced by fdac01d, whose parent
  is 9c93000 (the previous head); branch history shows one commit. The wrangler log shows the Octokit-encoded
  paths passing: `GET git/ref/heads%2Fmain`, `PATCH git/refs/heads%2Fmain`, `PUT contents/docs%2Ftest.xml`.
- Checked: Worker suite 49/49, app 236/236, `tsc` and lint clean.
- Not checked: the same through a real browser (cookie and Origin come from the browser there; the smoke test
  adds them by hand). GETs with the browser cookie already worked in production on 11-14.

## 2026-11-14 — Redeployed with the fixes; save and squash-save pass in production

- Deployed 03:44 UTC from dc7571e: `tei-iiif-editor-api` version 9577c9de (secrets via `--secrets-file`, a
  temp file removed on exit; new SESSION_KEY) and `tei-iiif-editor` version 4a514a61. `cf:build` again needed
  `NEXT_PUBLIC_OCR_MODEL_BASE` (first attempt failed without it).
- Real browser check on `nakamura196/tei-iiif-editor-squash-test` (`docs/test.xml`): GitHub sign-in, open
  file and page image, edit a line, save → `PUT contents/docs%2Ftest.xml` 200, new commit ccf286a (parent
  fdac01d). Edit again and save → squash path: `GET git/ref/heads%2Fmain` 200, `POST git/trees` 201,
  `POST git/commits` 201, `PATCH git/refs/heads%2Fmain` 200; ccf286a replaced by 84f3c91 (parent fdac01d).
- CPU per request on the API Worker (wrangler tail, 30 requests incl. both saves): 0–3 ms, all `ok`.
- Rollback target if needed later: `tei-iiif-editor` c2f5289d, then `wrangler delete tei-iiif-editor-api`.

## 2026-11-14 — Stage 2 spike: OCR and Annotorious/OpenSeadragon both work under Vite

Goal: check the two risky parts of Stage 2 before moving the frontend. Spike in `apps/editor/spike/`
(own `vite.config.ts`, a one-page React app, `run.mjs` drives it in headless Chromium). It imports the real
engine modules `lib/ocr/engines/ndl-koten.ts` and `tesseract.ts` unchanged, and sets up OpenSeadragon +
Annotorious the same way as `app/[locale]/editor/page.tsx`. Added devDeps `vite` 8.3.5 and
`@vitejs/plugin-react` 6.1.2 (pinned exact; both older than two weeks).

What the Next/webpack config did, and the Vite equivalent:

| webpack (next.config.js) | Vite |
|---|---|
| `externals: { 'onnxruntime-web': 'ort' }` | `resolve.alias` `onnxruntime-web` → a 10-line module re-exporting `window.ort` (`InferenceSession`, `Tensor`, `env`) |
| `IgnorePlugin` for `./ocr.worker.ts` | 10-line `transform` plugin replacing `new URL("./ocr.worker.ts", import.meta.url)` with `"about:blank"`, plus `optimizeDeps.exclude` for the package so the plugin sees it in dev |
| `asyncWebAssembly`, `.wasm`/`.onnx` asset rules | not needed: ort comes from the CDN, models from Hugging Face, tesseract.js loads its own worker/wasm from its CDN |
| `NEXT_PUBLIC_OCR_MODEL_BASE` | `define` (later: `import.meta.env.VITE_…`) |

Measured (sample `public/samples/ocr-sample/images/f1.png`; it is English text, so the NDL output is
meaningless and only shows that the pipeline runs end to end). Same result in `vite` dev and
`vite build` + `vite preview`:

- NDL region (PARSeq only): ok, ~3.6 s including model download.
- NDL full page (RTMDet + PARSeq): ok, 14 lines, 9.7–15.7 s (first run includes model download).
- Tesseract: ok, 8 lines, 0.6–1.0 s.
- OpenSeadragon opens the image; Annotorious loads, shows a programmatically added zone, and a new
  rectangle drawn with two clicks (same gesture as `e2e/add-zone.spec.ts`) fires `createAnnotation`.
- No page errors and no console errors (tesseract's "Parameter not found" warnings are its normal noise).
- Build: 335 ms. Chunks (gz): app 79 KB, OpenSeadragon 67 KB, Annotorious 179 KB, NDL package 20 KB — all
  except the app are split off as dynamic imports, as in Next.

Non-obvious facts:

- The NDL package imports `onnxruntime-web` as an ES namespace import (`import * as T from "onnxruntime-web"`)
  and uses only `InferenceSession` and `Tensor`. A static shim is enough because the package is imported
  dynamically after `ensureOrt()` has put `window.ort` in place.
- Without the worker plugin the build fails: `[UNRESOLVED_ENTRY] Cannot resolve entry module
  …/ndl-koten-ocr-web/dist/ocr.worker.ts` (Vite 8 bundles with Rolldown and follows the `new URL` pattern).
- The CDN ort is 1.22.0 while `package.json` lists `onnxruntime-web` ^1.30.0 (unused at runtime). Unchanged
  from today; worth aligning in Stage 3.
- Vite 8 warns that a `.ts` config with ESM syntax is loaded as CommonJS; harmless, goes away with
  `"type": "module"` or a `.mts` config.

Not checked: OCR on a real Japanese page image through the IIIF proxy (canvas taint path), and Safari.
Conclusion: neither part blocks Stage 2.

## 2026-11-14 — Stage 2: pages on react-router, i18n on use-intl

What changed (uncommitted, branch `feat/vite-spa-stage2`):

- Pages moved from `app/[locale]/*/page.tsx` to `apps/editor/src/pages/*.tsx` (git sees renames).
  Routes in `src/routes.tsx` (`createBrowserRouter`); entry `src/main.tsx`, `index.html`, `vite.config.mts`.
  The editor page is a lazy chunk. Dropped `home-test`, `test`, `test-simple` and the `/tei/...` server page.
- `/` → `/en` or `/ja` from `navigator.languages`; a path without a locale (`/editor?x`) gets one added
  (`src/LocaleLayout.tsx`); `/tei/:owner/:repo/*` → `/{locale}/editor?gh_owner=…` on the client.
  Unknown paths under a locale show a 404 page.
- `next/navigation` → `src/navigation.ts` (same `useRouter/useSearchParams/usePathname/useParams` names on
  react-router), `@/src/i18n/navigation` reimplemented (locale-prefixing `Link`/`useRouter`). Call sites only
  changed import paths. `next-intl` → `use-intl` (import path only; messages for both locales are bundled
  statically, ~52 KB raw).
- `next-themes` replaced by a 60-line provider: it works without Next, but renders an inline `<script>` meant
  for SSR and React logs an error for it on every load. Same storage key `theme`; `index.html` sets the class
  before first paint.
- Added `react-router` 8.5.1, `use-intl` 4.14.9 (same as next-intl's), `events` 3.3.0 (all exact).
- `lint` now runs `eslint` directly with the existing `.eslintrc.json`.

Non-obvious facts:

- **xml2js (the TEI parser) needs Node's `events`, `timers` and `stream`.** Next/webpack polyfilled them
  silently; Vite externalizes them, and `Parser` extends `events.EventEmitter`, so parsing would break at
  runtime with only a build warning. Fixed with aliases: `events` → the browserify `events` package (what Next
  used), `timers` and `stream` → tiny shims in `src/shims/`.
- **`next lint` rewrites `tsconfig.json`** (puts back `jsx: preserve`, the `next` plugin and `.next/types`)
  every time it runs, and the pre-commit hook runs it. Hence the switch to plain `eslint`.
- `tsconfig.json` excludes the Next-only files still in the tree (`app/api`, the layouts, `lib/auth.ts`,
  `middleware.ts`); they go in Stage 3.

Checked:

- `tsc`, lint: clean. Jest 236/236 (with `use-intl` mapped to the old next-intl mock until Vitest),
  worker 49/49. Playwright e2e 4/4 against `vite` dev (add-zone, layout, ocr, undo; they load samples, so
  xml2js parsing works). No console errors or warnings.
- Headless walk over `vite build` + `vite preview`: every route in both locales renders its heading with
  the right `<html lang>`; redirects for `/`, `/editor?x=1`, `/tei/o/r/a/b.xml`; 404 for unknown paths;
  in-app link click keeps the locale.
- Build: 0.4 s. Gzip: main chunk 197 KB, editor 103 KB, OpenSeadragon 67 KB, Annotorious 179 KB.

Not done yet in Stage 2: Vitest, signed-in flows against `wrangler dev` (GitHub list/save), one Worker for
assets + API (`run_worker_first`), removing `cf:*` OpenNext scripts. `cf:build` no longer works on this branch.

## 2026-11-18 — Stage 2: Jest → Vitest

What changed (branch `feat/vite-spa-stage2`): `vitest.config.mts` with two projects, `app` (jsdom,
`vitest.setup.js`, the old `jest.setup.js` with `vi.fn`) and `worker` (Node, no stubs). This replaces
`jest.config.js`, `worker/jest.config.js` and `tsconfig.test.json`. The Jest `moduleNameMapper` stubs
became `resolve.alias` entries. In tests, `jest.*` → `vi.*`, `jest.Mock` → `Mock` from `vitest`, and the one
`jest.isolateModules` + `require` → `vi.resetModules()` + `await import`. Added `vitest` 5.1.0,
`@vitest/coverage-v8` 5.1.0, `jsdom` 30.1.3 (exact). Removed `jest`, `jest-environment-jsdom`, `@types/jest`.
`pnpm smoke:api` now runs the real-GitHub test with `SMOKE=1 vitest run --project worker`.

Non-obvious facts:

- **The `lucide-react` stub could not stay.** It was a CommonJS `Proxy` that returned a component for any
  property. Vite's ESM interop cannot see named exports on a Proxy, so every icon came back `undefined`
  (16 component tests failed with "Element type is invalid"). The real package renders plain SVG in jsdom,
  so the stub was removed.
- **`vi.fn(() => x)` cannot be called with `new`** (Vitest 4+ keeps arrow semantics; Jest did not).
  `new Octokit()` in a mocked `@octokit/rest` failed with "is not a constructor". Use `vi.fn(function () {…})`.
- The old `'^@/components/ui/LanguageSwitcher$'` mapping never took effect in Jest: `'^@/(.*)$'` came first and
  Jest uses the first match. Not carried over.
- `pnpm test:coverage` writes into the committed `apps/editor/coverage/`. Restore it with
  `git checkout -- apps/editor/coverage` until it is removed in Stage 3.

Checked: Vitest 285/285 (same count as Jest 236 + Worker 49), `tsc`, lint clean, `pnpm audit --audit-level=high` has
no findings (14 moderate, 1 low, as before). The run takes 3.0 s, most of it creating jsdom 25 times.
The smoke test is picked up, and skipped without a token.

Still to do in Stage 2: signed-in flows against `wrangler dev`, one Worker for assets + API, removing the
OpenNext `cf:*` scripts. `docs/DEVELOPMENT.md` still describes Jest. It is an older general guide; update it with
Stage 3.

## 2026-11-18 — Stage 2: signed-in flows pass in a real browser (vite dev + wrangler dev)

What was added: `e2e/signed-in.spec.ts`, run by `pnpm smoke:browser` (`worker/scripts/browser-smoke.zsh`). The
script starts `wrangler dev` with a throwaway SESSION_KEY and `APP_ORIGIN=http://localhost:3100`; Playwright
starts `vite dev` on :3100. The spec seals the `gh auth token` into `tie_session` the way the OAuth callback does
and puts it into the browser with `context.addCookies` (HttpOnly, Secure, Path=/api), so the browser itself sends
the cookie and Origin. No dev OAuth App needed. The spec is skipped without `SESSION_KEY`/`GH_TOKEN`, so
`pnpm e2e` is unchanged. Two tests: repo list + folder listing; open `docs/test.xml`, edit line 1, save, edit
again, save.

Bugs found (both invisible to unit tests and to `pnpm smoke:api`):

- **Opening a GitHub file did nothing.** The editor decoded the file with `Buffer.from(…, 'base64')`. Next
  polyfilled `Buffer` in the browser; Vite does not. The `ReferenceError` went into an empty `catch`, so the page
  just showed "load a file". Same call in `GitHubFileBrowser.tsx` and `lib/github-tree-api.ts`. Fixed with
  `lib/base64.ts` (`base64ToUtf8`, plus `utf8ToBase64` moved there from `github-routes.ts`). The empty `catch` now
  logs. Unit test `__tests__/base64.test.ts` (non-BMP chars, GitHub's line-wrapped base64, same output as Buffer).
- **Vite reloaded the page in the middle of a test.** Playwright writes trace resources (`.html`) under
  `e2e/.artifacts/`, inside the Vite root, and Vite answers a new HTML file with a full reload. In-flight
  `/api/gh` requests were aborted, and Octokit reports an aborted fetch as `500 with id UNKNOWN`, while the
  Worker log showed only 200s. `server.watch.ignored` now excludes `e2e/.artifacts`, `e2e/.report`, `coverage`,
  `dist`. Dev-only; not a production problem.

Test-side pitfalls:

- A full `page.goto` while repo pages 2..10 are loading aborts them the same way (`500 with id UNKNOWN`). The
  spec waits for `networkidle` first. In the app the switch to a repo is a client-side route, so nothing is aborted.
- Running the spec twice within a few minutes: the first save of the second run is squashed into the last
  commit of the first run (same message, same author). That is the intended behaviour; the spec accepts either
  parent for the first save and requires the second save to share the first one's parent.

Checked: `pnpm smoke:browser` 2/2, twice in a row, no console errors. Commits on
`nakamura196/tei-iiif-editor-squash-test`: run 1 `84f3c91 → c9ea46f → (squashed) f5e495a` (parent 84f3c91);
last run `cb31314 → 5bda2fc → (squashed) 97fe5e9`. Second-save calls seen from the browser:
`GET contents/docs%2Ftest.xml`, `GET git/ref/heads%2Fmain`, `GET commits/<sha>`, `GET user`, `POST git/trees`,
`POST git/commits`, `PATCH git/refs/heads%2Fmain`. Vitest 288/288, `tsc`, lint clean.

Not checked: the real OAuth round trip locally (needs a dev OAuth App; production sign-in already works on
the same Worker code). The page image through `/api/iiif-proxy` was not asserted.

Still to do in Stage 2: one Worker for assets + API (`run_worker_first`), removing the OpenNext `cf:*` scripts.

## 2026-11-18 — Stage 2: one Worker for the site and the API (local only, not deployed)

What changed: `apps/editor/wrangler.jsonc` now describes the only Worker, `tei-iiif-editor`:
`main: worker/src/index.ts`, `assets.directory: dist`, `run_worker_first: ["/api/*"]`,
`not_found_handling: "single-page-application"`, custom domain `tei-editor.ldas.jp`, `APP_ORIGIN` as a var.
`worker/wrangler.jsonc` (the separate `tei-iiif-editor-api` with three path routes) is removed. Scripts:
`cf:build`/`cf:preview`/`cf:deploy`/`api:deploy` removed; added `build:cf` (vite build without the ONNX files,
model base = Hugging Face), `preview:cf` (build:cf + `wrangler dev` serving site and API on :8787) and `deploy:cf`.
`dev:api` and the two smoke scripts use the root config; they `mkdir -p dist` first because wrangler refuses to
start when the assets directory is missing.

Non-obvious facts:

- `/api/*` not matched by the Hono app returns the app's JSON 404, so the old Next routes (`/api/github/*`) now
  answer 404 instead of falling through to `index.html`. Intended (they were the Stage 1 fallback).
- The SPA fallback applies to navigation requests (`Sec-Fetch-Mode: navigate`, per the wrangler log); a missing
  asset fetched by script still gets a 404, which is what we want for broken chunk URLs.
- `build:cf` has to set the model base itself. Before, it had to be typed by hand on every deploy, and a deploy
  without it failed (see 2026-11-14). The dist upload is 32 files, 76 KiB (`wrangler deploy --dry-run`).
- Secrets on the production Worker `tei-iiif-editor` (names only): `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
  `NEXTAUTH_SECRET`. `SESSION_KEY` is missing and has to be put before the deploy. A new key signs everyone out once.

Checked (local, `wrangler dev` on the root config over the `build:cf` output): `/`, `/en`, `/ja/editor`,
`/tei/o/r/a.xml` → `index.html` (right `<html lang>` after the client runs); `/favicon.svg`, `/models/ndl.yaml`
static; in the wrangler log only `/api/*` ran the Worker, the rest came from assets. `/api/auth/session` → `{}`,
`/api/auth/signin` → 302 to GitHub with `redirect_uri` on the same origin, `/api/iiif-proxy` → a JPEG from
the U-Tokyo IIIF server, `/api/nope` and `/api/github/repos` → JSON 404. Vitest 288/288, `tsc`, lint clean,
`pnpm smoke:api` 1/1, `pnpm smoke:browser` 2/2 (save + squash-save on the test repo).

Cutover, not done yet: put `SESSION_KEY` on `tei-iiif-editor`; `pnpm deploy:cf`; then take the three routes off
`tei-iiif-editor-api` (routes win over the custom domain, so until then it still answers `/api/auth|gh|iiif-proxy`).
Keep that Worker itself for the Stage 2 rollback. After: production smoke in both locales, and `wrangler tail`
to confirm page loads do not invoke the Worker.

## 2026-11-18 — Stage 2 cut over in production

Before: `tei-iiif-editor` version `4a514a61-3ec6-4973-9d0b-0a91e038b0e0` (OpenNext), `tei-iiif-editor-api`
`9577c9de-b1b8-4672-816e-623ddc3a2d7b` on three zone routes. Steps: `SESSION_KEY` put on `tei-iiif-editor`
(new random key; everyone signs in again once); `pnpm deploy:cf` from the uncommitted working tree of
`feat/vite-spa-stage2` → version `36d54ec4-da25-4503-9a0a-3494e02c1aaa`; the three routes of
`tei-iiif-editor-api` deleted through the zone routes API (`wrangler` has no command for it; the wrangler OAuth
token can do it). The `tei-iiif-editor-api` Worker itself is kept.

Before the cutover: Vitest 288/288, e2e 4/4 (+2 signed-in skipped), `smoke:browser` 2/2, `smoke:api` 1/1.

Checked in production: headless Chromium over 18 paths (every page in both locales, 404, `/tei/...` and
locale-less redirects): right heading and `<html lang>`, no console errors. `/api/auth/session` → `{}`,
`/api/auth/signin` → 302 with `redirect_uri=https://tei-editor.ldas.jp/api/auth/callback/github`,
`/api/iiif-proxy` → JPEG, old `/api/github/*` → JSON 404, all JS/CSS from `index.html` 200.
`wrangler tail` while loading 5 pages and 1 API call: one invocation, `/api/auth/session`, CPU 0 ms. Page loads
do not run the Worker.

Not checked by me: the real GitHub sign-in round trip and a save in production (needs a person's browser).

Rollback: `wrangler rollback 4a514a61-3ec6-4973-9d0b-0a91e038b0e0 --name tei-iiif-editor` and put the three
routes back on `tei-iiif-editor-api` (`wrangler deploy` of `apps/editor/worker/wrangler.jsonc` from `45efff6`).

## 2026-11-18 — Stage 3: Next and OpenNext removed

PR #75 (Stage 2) merged as 1850ba4. On `feat/vite-spa-stage3`: removed `app/` (pages, layouts, the Next API
routes; `globals.css` moved to `src/`), `middleware.ts`, `next.config.js`, `open-next.config.ts`, NextAuth
(`lib/auth.ts`, its types and mocks), `lib/github-api-response.ts`, the spike, the committed `coverage/`, and
`packages/storage-github` (nothing imported it). Dependencies dropped: next, next-auth, next-intl, next-themes,
@opennextjs/cloudflare, eslint-config-next. ESLint now uses eslint:recommended + @typescript-eslint + react-hooks
(same locked versions eslint-config-next pulled in: 8.59.3, 5.2.0); three `@next/next/no-img-element`
disables removed. The route test in `__tests__/lib/github-file-list.test.ts` now calls `handleGitHubRoute`
(lib/github-routes.ts, the browser copy of the old route) instead of the deleted Next route.
Docs rewritten: CLAUDE.md, CONTRIBUTING.md (with a "what changed" section for the co-maintainer), README.md,
apps/editor/README.md, docs/DEVELOPMENT.md (799 → ~130 lines), `.env.local.example`.
Checks: tsc, lint clean, Vitest 288/288, `vite build`, e2e 4 passed / 2 skipped (signed-in, no API Worker).

CPU, before and after (Workers Free limit 10 ms):

| | before (OpenNext, 2026-11-13, n=135) | after (Vite SPA + Hono, wrangler tail) |
|---|---|---|
| Page loads | median 20, p90 126, max 543 ms; 72/86 over 10 ms | Worker not invoked (static assets) |
| API routes | median 8–37 ms; most over 10 ms | 0–3 ms on every route (tail samples of 25 and 30 requests, 2026-11-14; 0 ms after the cutover) |

Not checked yet: a full day of production analytics after the cutover (only tail samples so far).

## 2026-12-02 — Branch support (#95) deployed

- Before deploying, checked #95 in a real browser against local `vite dev` + `wrangler dev` (session cookie
  sealed from the `gh auth token`), on branch `check-1201` of `nakamura196/tei-iiif-editor-squash-test`:
  save (9140ea2), "Create new file" (46c5742) and "Save as" to the same repository (11d0cd9) all landed on
  the branch and `main` did not move; a save with no branch landed on `main` (74816c9).
- Found, not caused by #95 (present since 2025-07): the folder lists in "Create new file" and "Save as"
  are always empty. The API returns `{type: 'directory', files}`, but the dialogs read `{type: 'dir', content}`
  or a bare array; the new-file browser also fetches before the selected repository is set. Saving still works.
- Deployed 2026-12-02 04:40 UTC (13:40 JST) from 2528ec7: `tei-iiif-editor` version 36cb8d91; previous
  version a0947428 (rollback target). `wrangler tail` showed 0 API requests in the 40 s before.
- Pitfall: an untracked `apps/editor/public/models-ndl-lite/` (local ONNX copies, up to 40 MB) is copied
  into `dist` and wrangler refuses assets over 25 MiB, so the first deploy attempt failed with nothing
  uploaded. Moved the folder aside for the deploy. The same folder stops `wrangler dev` from starting
  (worked around with `--assets` pointing at an empty folder).

## 2026-12-04 — OCR book list and book status (#96, #97) deployed

- Deployed 2026-12-04 05:5x UTC (14:5x JST, during staff hours, at the owner's request) from f816233:
  `tei-iiif-editor` version fe3a7c9e; previous version 36cb8d91 (rollback target). `wrangler tail` showed
  23 API requests in the 40 s before, so someone was working. 0 requests and 0 exceptions in the 30 s after.
- The same `public/models-ndl-lite/` pitfall as on 12-02: the first attempt failed with nothing uploaded; the
  folder was moved aside for the deploy and put back.
- Production serves the new editor chunk (it contains the book status selector).

## 2026-12-04 — Rename to Utsushi, public trial, docs (#98–#103) deployed

- Deployed 2026-12-04 ~22:4x JST from 72e63c7: version e190fb48; previous version fe3a7c9e (rollback target).
  Before this, the latest deployment was still fe3a7c9e, so #98 (status-by) also went out only now.
- Pitfall: the owner's first `pnpm deploy:cf` ran on a local `main` still at d890c0e (not pulled), and also
  hit the `public/models-ndl-lite/` 25 MiB limit (nothing uploaded). Pulled to 72e63c7, moved the folder
  aside, deployed, put it back. Pull before deploying.
- Checked in production (Chrome, signed in): /ja/docs and all 13 linked pages render; /en/docs renders
  (title "Documentation - Utsushi"). On a public repo without push access (dracor-org/gerdracor) the
  editor shows the "trial" banner and Save opens the dialog "cannot save to this repository" with
  Cancel / Download XML. Not checked: the signed-out dialog (sign in and restore the edits), fork-free.

## 2026-12-05 deploy (#107 + #108 + #109)

- Deployed 2026-12-05 ~09:5x JST from main 5e982fa: version c53f68e9; previous version 7e9be471 (rollback target).
  Includes #107 (utsushi.ldas.jp route, merged just before), #108 (editor header menu) and #109 (`&lt;` fix).
- Pitfall avoided: until #107 was merged, main still had the route `tei-editor.ldas.jp`; deploying main without it
  would have taken utsushi.ldas.jp off the Worker and clashed with the redirect Worker. Check `wrangler.jsonc` on main
  before deploying whenever production was deployed from a branch.
- `public/models-ndl-lite/` (150 MB, untracked) moved aside for the deploy and put back.
- Checked: unit 587, build; tei-editor.ldas.jp/editor?x=1 → 301 to utsushi.ldas.jp/editor?x=1; English sample
  shows `<surface>` / `<zone>` as characters; the editor bar shows only Load/Download XML, More, Sign in.

## 2026-12-05 deploy (#106)

- Deployed 2026-12-05 10:25 JST (01:25 UTC) from main c314603: version 1124d7b9; previous version c53f68e9 (rollback target).
  #106 (news and docs pages on the LDAS Design System v0.6.0 page components) was first brought up to main
  (merge 3aa7c7c, no conflicts); unit 587, typecheck, lint, build and CI passed before merging.
- The `public/models-ndl-lite/` pitfall again: the first attempt failed with "Asset too large" (nothing uploaded).
  Moved the folder aside, deployed, put it back. This keeps recurring; consider excluding it from the build.
- Checked on production: /ja/news (list with the 2026-12-05 rename item), /ja/docs (left TOC, mode cards, right TOC).
- Follow-up: PR #113 (merged a3c1adf) adds `apps/editor/public/.assetsignore` with `*.onnx`. `wrangler deploy --dry-run`
  fails with "Asset too large" without it and passes with it, so the folder no longer needs moving aside.

## 2026-12-05 deploy (#112)

- Deployed 2026-12-05 01:28 UTC (10:28 JST) from main 444989b: version d99b3ae7; previous version 1124d7b9 (rollback target).
  Only #112 (page OCR: choose the type and subtype given to the lines read; toyo-bunko/requests#13) is new.

## 2026-12-05 deploy (#113 + #111 + #115)

- Deployed 2026-12-05 03:21 UTC (12:21 JST) from main cc1e234: version 9c1c226d; previous version d99b3ae7 (rollback target).
  New: #113 (`.assetsignore` for `*.onnx`), #111 (workflow statuses per folder, CSV export of the book list; Stage 1)
  and #115 (status history, index v2, credit column, history pop-up; Stage 2).
- Recorded afterwards (2026-12-05) from `wrangler deployments list` and `git log`; checks made at the time were not noted.

## 2026-12-05 deploy (#119)

- Deployed 2026-12-05 16:16 UTC (2026-12-06 01:16 JST) from main b9b53a2: version 06d4eedb; previous version 9c1c226d
  (cc1e234, rollback target). Only #119 (narrow line spacing toggle in the transcription list) is new.
- `public/models-ndl-lite/` stayed in place; `.assetsignore` (#113) kept the onnx files out, the deploy passed first time.

## 2026-12-05 deploy (#117 + #118)

- Deployed 2026-12-05 16:28 UTC (2026-12-06 01:28 JST) from main a99211b: version 58146146; previous version 06d4eedb
  (#119, rollback target). New: #117 (continue where you stopped, browser only; Stage 3) and #118 (assignee per book; Stage 4).
- #118 conflicted when squash-merged after #117 and was rebased onto main (unit 704, typecheck, lint, build passed).
- Checked on production with books-list (config 7e8e0037: four statuses, `"assignment": true`): four stages,
  the assignee column, bulk assignment and the 11 collaborators in the picker. "Continue" was checked locally on a99211b.

## 2026-12-05 deploy (#120)

- Deployed 2026-12-05 17:01 UTC (2026-12-06 02:01 JST) from main 6e91597 in a clean worktree at origin/main:
  version 1d20e233; previous version 58146146 (rollback target). Only #120 (editor header no longer crowded when the
  assignee is on: small "assignee ▾" button, logo outside the shrinking part) is new.
- The first request after the deploy still returned the old entry script (index-CEvDgMP2.js); a few seconds later
  every request, with and without a cache-busting query, returned the new one (index-BI6TTdzq.js).

## 2026-12-06 deploy (#121)

- Deployed (morning JST) from main 18180d3: version a1001e6c-6e80-4aca-86d0-6d15a843038e. Status and assignee in the
  editor apply to the whole book again (per page in the page list). smoke:ocr-books-status 3/3 passed.

## 2026-12-06 deploy (#122)

- Deployed from main 84bb812 in a clean worktree at origin/main: version eeb48fd0-82f7-489e-8eb5-5a540401468a;
  previous version a1001e6c (rollback target). Only #122 (the "last update" column in the book lists: last commit
  per book via GET /repos/{o}/{r}/commits, visible rows only) is new.
- Checked on production (utsushi.ldas.jp, signed in) with a private six-book test data repository: the column shows
  "nakamura196 · 4 日前" for all six books. tei-editor.ldas.jp answers 301 to utsushi.ldas.jp.

### 2026-12-06 (2): #123

- #123 (line details under the text; page buttons by the image with a left/right swap) had been reported to the
  client as live on the morning of 12-06, but it was still an open PR. Merged (1972433) and deployed by nakamura196
  from a clean worktree at origin/main: version c0913b3f-7ff8-47b1-8cee-d987aa6ff387; previous version
  eeb48fd0 (rollback target).
- Checked on production: the served index-BhzTPgPs.js contains the new message "ページ送りの左右を入れ替える".
- To keep this from happening again, CLAUDE.md gets a "Deploy after merge" section (#126).
- #125 (ea19cce, merged 33 s after #123, about 3 minutes before this deploy) is NOT in c0913b3f. Checked on
  2026-12-06 with a private 2,389-book data repository (signed in): none of the served chunks contains
  the new message `lastCommitPaused`, `sessionStorage` appears only in React Router's code, nothing is written to
  sessionStorage, and a reload asked GitHub again for the same 22 visible rows. So the worktree was built at
  1972433, before #125 landed. #125 (ask only for rows visible 0.3 s after scrolling stops, stop below 10% of the
  hourly limit, keep answers 10 minutes in sessionStorage) goes live with the next deploy from origin/main.
- Lesson: after a deploy, check that the served bundle contains a string from every PR meant to go out, not only
  from one of them.

## 2026-12-06 deploy (#125)

- Deployed from origin/main a27bf93 in a clean worktree: version 70e0699f-012d-40f4-ad10-20bf87c50602; previous
  version c0913b3f (rollback target). New for users: #125 only (#124 and #127 touch tests only).
- Checked on production with the private 2,389-book data repository (signed in): the served index-DXWPu7KL.js
  contains the `lastCommitPaused` message; the first visit asked for the 21 visible rows and stored the answers in
  sessionStorage; a reload asked 0 times; scrolling the whole list top to bottom in 5.6 s (112 steps, 50 ms apart)
  then waiting 3 s asked 12 times, only for the rows left on screen at the bottom. Before #125 the same scroll could
  queue a call for every row passed (up to 2,389).

## 2026-12-19 deploy (#138)

- Deployed 2026-12-19 03:52 UTC (12:52 JST) from origin/main ed7a56c in a clean worktree: version
  693c9ebc-e90f-40d0-a361-25a574ff432e; previous version bc8f993a-aa17-4e28-b3e4-b22b4e0087e4 (rollback target).
  New for users: #138 only (re-read several pages at once; the editor's header replaced by an icon rail).
- Before merging, against real GitHub from a local build: `pnpm smoke:browser` 2/2 (save, then squash-save, on the test
  repository) and `pnpm smoke:editor-header` 3/3 (1440, 1100 and 390 px; read only, no write request in the Worker log).
- Pitfall: without `OCR_BOOKS_REPO` the second one skips every test and still exits 0, so read the counts, not the
  exit code. Its default branch `books-list` no longer exists in the data repository; pass `OCR_BOOKS_BRANCH=main`.
- Checked on production, signed out, in headless Chromium: a TEI file opens, the rail shows its six tabs and the save
  button, no page errors. Not checked: signing in and saving to GitHub on production.

## 2026-12-19 deploy (#139)

- Deployed 2026-12-19 04:07 UTC (13:07 JST) from origin/main 7e20980 in a clean worktree: version
  d33448ee-b9bf-465f-a19f-73dc75a45652; previous version 693c9ebc-e90f-40d0-a361-25a574ff432e (rollback target).
  New for users: the page about the new screen, its announcement, and tables drawn as tables in the documentation.
- Checked on production in both languages: the page, the announcement, the pictures and the tables.

## 2026-12-19 deploy (#140)

- Deployed 2026-12-19 04:48 UTC (13:48 JST) from origin/main 5300157 in a clean worktree: version
  0b63fb7e-c859-4ff2-9582-c85cd27db717; previous version d33448ee-b9bf-465f-a19f-73dc75a45652 (rollback target).
  New for users: a four-minute video (Japanese voice and captions) in the page about the new screen.
- Checked on production in Chrome, in both languages: the page shows the player and the video plays.

## 2026-12-19 deploy (#142)

- Deployed 2026-12-19 05:45 UTC (14:45 JST) from origin/main da63e7a in a clean worktree: version
  37631c79-34fe-4833-9672-c8f60d4e663e; previous version 0b63fb7e-c859-4ff2-9582-c85cd27db717 (rollback target).
  New for users: "Read many pages again" leaves out blank leaves and pages that would lose their regions, and does not
  use a reading that is one character over and over.
- Checked on production: the served JS holds the new messages, the documentation text and the repeated-letter check, and
  the three changed files are identical to the build. Not checked: running the OCR on production.

## 2026-12-19 deploy (#144, #145)

- Deployed 2026-12-19 13:43 UTC (22:43 JST) from origin/main 4e0ad90 in a clean worktree: version
  87476d37-7f74-4f76-9a13-3b77aff20f33; previous version 37631c79-34fe-4833-9672-c8f60d4e663e (rollback target).
  New for users: TongGuOCR lines take their regions in reading order (fewer short lines on the wrong region), and the
  comparison lets the user keep the present text line by line.
- Checked on production: the served JS holds the new messages, and the two files that hold them are identical to the
  build. Not checked: running the OCR on production.

## 2026-12-19 deploy (#147)

- Deployed 2026-12-19 16:16 UTC (2026-12-20 01:16 JST) from origin/main 3c30e25 in a clean worktree: version
  9361b0a4-1520-45ac-989d-ccd57048e9ef; previous version 87476d37-7f74-4f76-9a13-3b77aff20f33 (rollback target).
  Nothing changes for users yet: the line boxes are used only when Local OCR reports the `lines` mode, which is in
  its main branch but not in the released 0.1.15.
- Checked on production: the served editor JS holds the mode check and is identical to the build. Not checked: running
  the OCR on production.

## 2026-12-20 deploy (#148)

- Deployed 2026-12-20 05:28 UTC (14:28 JST) from origin/main ecb352e in a clean worktree: version
  ef666907-fa64-4ca3-b727-e00534745b65; previous version 9361b0a4-1520-45ac-989d-ccd57048e9ef (rollback target).
  New for users: "Reading with TongGuOCR" (ja, en) says what finds the lines. Text only. Local OCR 0.1.16, which the
  text refers to, was released on GitHub before this deploy.
- Checked on production: the served documentation JS holds the new text in both languages and is identical to the build.
  The first fetch right after the deploy did not show the English text; four later fetches did.

## 2026-12-21 deploy (#150)

- Deployed 2026-12-22 05:44 UTC (14:44 JST) from origin/main d6725c7 in a clean worktree: version
  048f03ec-16bc-40ef-b597-6eb117f8aabc; previous version ef666907-fa64-4ca3-b727-e00534745b65 (rollback target).
  New for users: comparing the present text with a reading no longer freezes the page (017-01 p. 39 of 酉蓮社本).
- Checked: the two served JS files that hold the change are identical to the build. The same build, served locally, read
  p. 39 with TongGuOCR (text only) in a browser: the comparison came up after 20 s and could be applied. A server with
  the older code crashed the browser tab on the same page. Not checked: the OCR on the production address, and the
  reading with boxes.

## 2026-12-23 deploy (#151)

- Deployed 2026-12-23 01:21 UTC (10:21 JST) from origin/main a266140 in a clean worktree: version
  bf741d8e-b6ea-40a6-a79e-02d14a3d4f91; previous version 048f03ec-16bc-40ef-b597-6eb117f8aabc (rollback target).
  New for users: the readings of a whole-book OCR stay in the browser, so a crash or a closed tab does not lose them.
- Checked on production: the two served JS files that hold the change are identical to the build. In headless Chromium,
  signed out, with made-up OCR replies: the page was crashed after 4 of 10 pages; opening the same file again brought
  the 4 back, and only the other 6 were read. Not checked: a real OCR run, or a file opened from GitHub.

## 2026-12-23 deploy (#152)

- Deployed 2026-12-23 06:22 UTC (12/23 15:22 JST) from origin/main e85f037 in a clean worktree: version
  8c75f8ef-c3cf-4339-bdb6-c9042d4626bd; previous version bf741d8e-b6ea-40a6-a79e-02d14a3d4f91 (rollback target).
  New for users, with TongGuOCR only: single small glosses get a line and region of their own (on by default), and
  spaces inside a line can be ignored (default), written as full-width spaces, or used to split the line.
- Checked on production: the three served JS files that hold the change are identical to the build. In headless
  Chromium, signed out, with real images and recorded OCR replies: 020-02 pp. 24 and 27 were read, replaced and
  downloaded in both space modes; no character changed. Some earlier tries timed out while the computer was at a load
  of 170 to 257; 15 plain loads of the editor all succeeded. Not checked: a real OCR run, a drawn range, or a file
  opened from GitHub.

## 2026-12-24 deploy (#155)

- Deployed 2026-12-24 00:57 UTC (09:57 JST) from origin/main 37fecca in a clean worktree: version
  21cb8055-484b-43dc-a41d-a1f75fea949b; previous version 8c75f8ef-c3cf-4339-bdb6-c9042d4626bd (rollback target).
  New for users: the book OCR reads every page asked for; pages with a status or typed lines are read but left out of
  the replacement until ticked.
- Checked on production, in headless Chromium with a stand-in GitHub in the browser (no real repository): the whole of
  017-01 (141 pages) with real TongGuOCR results read beforehand, then replaced and saved. 107 pages offered, no typed
  page changed. With the typed pages included, 327 of 328 line types were kept; the lost one is on a line OCR had missed.
- Found while checking 017-03: when the whole book has a status, every page counts as worked on, so the button first
  says "replace 0 pages" until "Replace these pages too" is pressed. To fix: count only per-page statuses and types.
- Known limit: characters corrected by hand are not carried over when a page is replaced.

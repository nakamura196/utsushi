# Development Guide

How to work on Utsushi (formerly TEI/OCR Editor; repository `nakamura196/utsushi`). Background on the Vite migration: [plans/vite-spa.md](plans/vite-spa.md) and [notes/vite-spa.md](notes/vite-spa.md).

## Architecture

- **Browser app**: Vite + React single-page app in `apps/editor` (`src/`, `components/`, `lib/`).
- **API Worker**: one Hono Worker in `apps/editor/worker/src`, only for `/api/*`: GitHub OAuth sign-in (`/api/auth/*`), a pass-through to `api.github.com` (`/api/gh/*`), and an image proxy (`/api/iiif-proxy`).
- **One Cloudflare Worker, `tei-iiif-editor`**, serves both (`apps/editor/wrangler.jsonc`): `dist/` as static assets with single-page-app fallback, and the Worker only for `/api/*`. Custom domain: `utsushi.ldas.jp` (the former `tei-editor.ldas.jp` redirects to it).
- **Packages**: `packages/shared-types` (types) and `packages/storage-core` (storage abstraction).

## Prerequisites

- Node.js 18+
- pnpm 9.15.2
- A GitHub OAuth App, only if you need real sign-in

```bash
pnpm install
```

## Running locally

```bash
pnpm dev              # Vite on http://localhost:3000
```

Without the API Worker you cannot sign in with GitHub, but local files can still be opened and edited.

For sign-in, start the API Worker in a second terminal (`GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` must be in the environment):

```bash
cd apps/editor
pnpm dev:api          # wrangler dev on http://localhost:8787
```

Vite proxies `/api/auth`, `/api/gh` and `/api/iiif-proxy` to port 8787 (override with `API_WORKER_URL`). `dev:api` makes a new `SESSION_KEY` on every start. Set the OAuth App callback URL to `http://localhost:3000/api/auth/callback/github`.

To run the built site and the API together on http://localhost:8787 (as in production):

```bash
cd apps/editor
pnpm preview:cf
```

Keep secrets in 1Password and inject them with `op run`; do not write them to files.

## Repository layout

```
apps/editor/
├── src/            routes.tsx (react-router), pages/, i18n/, shims/, globals.css
├── components/     auth, dialogs, github, layout, ocr, providers, tei, ui, viewer
├── lib/            TEI parsing and editing, GitHub client code, OCR, session
├── messages/       en.json, ja.json (use-intl)
├── worker/         API Worker (src/), tests (test/), smoke scripts (scripts/)
├── __tests__/      unit tests
├── e2e/            Playwright tests
└── wrangler.jsonc  Worker and assets configuration
```

Notes:

- Routes are defined in `src/routes.tsx`; the editor page is a separate lazy-loaded chunk.
- UI strings live in `messages/en.json` and `messages/ja.json`; add every new string to both. URLs are `/ja/...` and `/en/...`.
- The theme is handled by `components/providers/ThemeProvider.tsx`; styling is Tailwind CSS 4.
- GitHub logic runs in the browser (`lib/github-routes.ts`, `lib/github-fetch.ts`) and reaches GitHub through `/api/gh`. The token stays in the Worker.
- `NEXT_PUBLIC_OCR_MODEL_BASE` is still the name of the build-time variable for the OCR model base URL (kept on purpose).

## Scripts

From the repository root (Turborepo): `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm lint`, `pnpm type-check`.

In `apps/editor`:

| Script | What it does |
|--------|--------------|
| `pnpm dev` | Vite dev server (port 3000) |
| `pnpm dev:api` | API Worker with `wrangler dev` (port 8787) |
| `pnpm build` | Production build into `dist/` |
| `pnpm build:cf` | Build as deployed (no ONNX models; models loaded from Hugging Face) |
| `pnpm preview:cf` | `build:cf`, then site and API together on port 8787 |
| `pnpm deploy:cf` | `build:cf`, then `wrangler deploy` (maintainer only) |
| `pnpm lint` | ESLint |
| `pnpm type-check` | `tsc --noEmit` |
| `pnpm test`, `test:api`, `test:watch`, `test:coverage` | Vitest |
| `pnpm e2e`, `e2e:headed`, `e2e:report` | Playwright |
| `pnpm smoke:api`, `smoke:browser` | Run against real GitHub on a test repository (maintainer only) |

## Coding standards

- TypeScript throughout.
- ESLint 9 with the legacy `.eslintrc.json` at the repository root (`eslint:recommended`, `@typescript-eslint`, `react-hooks`). `pnpm lint` sets `ESLINT_USE_FLAT_CONFIG=false`.
- Tailwind CSS utility classes for styling.
- Commit messages: conventional commits (`feat:`, `fix:`, `docs:`, ...).
- A husky pre-commit hook runs lint, type-check and tests.

## Testing

Vitest has two projects (`apps/editor/vitest.config.mts`):

- **`app`**: components and `lib` in jsdom. Heavy modules (use-intl, the OCR engine, Tesseract.js, `@nakamura196/react-ui`) are replaced by stubs in `__mocks__/`.
- **`worker`**: the API Worker and the browser-side save code, in Node, without stubs.

```bash
cd apps/editor
pnpm test                         # both projects
pnpm test:api                     # worker project only
pnpm test:coverage
pnpm exec vitest run <file>       # one file
pnpm e2e                          # Playwright
```

The real-GitHub smoke tests (`pnpm smoke:api`, `pnpm smoke:browser`) write to a test repository and are run by the maintainer only.

## Deployment

Production is one Cloudflare Worker, `tei-iiif-editor`, deployed by hand by the maintainer:

```bash
cd apps/editor
pnpm deploy:cf
```

Merging to `main` does not deploy. The Worker needs three secrets, set once with `wrangler secret put`: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_KEY` (32 random bytes, base64). `APP_ORIGIN` is a plain variable in `wrangler.jsonc`. The GitHub OAuth App callback URL for production is `https://utsushi.ldas.jp/api/auth/callback/github`. The former address `tei-editor.ldas.jp` only redirects to `utsushi.ldas.jp` (same path and query).

## Adding a new editing mode

A mode is chosen by the data repository's `.tei-editor.json`, not by the user. To add one:

1. `lib/editor-mode.ts`: add the id to `EDITOR_MODES`, and parse any new settings in `parseModeConfig` (with tests in `__tests__/lib/editor-mode.test.ts`).
2. `src/pages/EditorModeSwitch.tsx`: lazy-load the new editor page and pick it for the new mode. Keep it a separate chunk so OCR users never load it.
3. `src/routes.tsx`: only if the mode needs a page of its own besides `/editor` (as `/books` does).
4. `lib/editor-modes-catalog.ts`: add an entry (id, icon, optional link, the `.tei-editor.json` snippet). The top page and the documentation overview render from this list.
5. `messages/ja.json` and `messages/en.json`: add `Modes.<id>` with `title`, `description`, `enable`, `howToOpen`, `open` (when the entry has a link), and `imageAlt` (what the screenshot shows).
6. The card's screenshot: add a function for the mode to `SHOTS` in `scripts/mode-thumbnails.mjs`, set `image: '/modes/<id>.webp'` in the catalog entry, and run `node scripts/mode-thumbnails.mjs http://localhost:3000 <id>` against a running `pnpm dev` (the API Worker is not needed). It opens the screen at 1440×900 and writes `public/modes/<id>.webp`, 1200 px wide (keep it under 150 KB). **The top page is public, so only public data may appear.** The script never signs in: for screens that need a session it answers `/api/auth/session` and `/api/gh/*` itself from a made-up repository (`demo-user/…`, public-domain page images); add the files the new screen reads there. Unanswered GitHub calls are printed as `(not faked)`. Look at the image before committing it.
7. `content/docs/modes/<id>/`: add `01-using.ja.md`, `01-using.en.md`, `02-data-format.ja.md` and `02-data-format.en.md` (the first `# ` heading is the page title; the number in the file name is the order). `/docs` finds them by itself; `__tests__/lib/docs.test.ts` fails when a mode in the catalog has no `01-using` in both languages, or a file has no counterpart in the other language.
8. Announce it in `content/news.ts` (お知らせ) when it is ready for users.

## Pull requests

1. Branch from `main` (`git checkout -b feature-name`).
2. Make the change with tests. If you change user-facing text, update both `messages/en.json` and `messages/ja.json`.
3. Run `pnpm lint`, `pnpm type-check` and `pnpm test`.
4. Open a pull request describing what changed and how you tested it.

## Troubleshooting

- **Sign-in does nothing in `pnpm dev`**: the API Worker is not running, or `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` are missing. Start `pnpm dev:api`.
- **Signed out after restarting `dev:api`**: expected; `SESSION_KEY` is regenerated on each start.
- **Port 3000 in use**: Vite uses `strictPort`, so it stops instead of picking another port. Free the port or set `PORT`.
- **Missing OCR models in dev**: `pnpm dev` runs `copy-ocr-models` first; run it again if `public/models` is empty.
- **Dependency problems**: delete `node_modules` and run `pnpm install`.

# @tei-iiif-editor/editor

Utsushi (formerly TEI/OCR Editor): a Vite + React single-page app and one Hono API Worker, served together by a Cloudflare Worker named `tei-iiif-editor`.

## Features

- **TEI document editor**: visual editing of TEI XML (lines, zones, attributes)
- **IIIF image viewer**: OpenSeadragon, with Annotorious annotations
- **GitHub sign-in**: OAuth, handled by the API Worker
- **OCR**: browser-side OCR (NDL Koten OCR, Tesseract.js)
- **Drag and drop**: reorder lines (dnd-kit)
- **Japanese and English UI**

## Technology

- **Build**: Vite 8, React 19, TypeScript
- **Routing**: react-router (`src/routes.tsx`)
- **i18n**: use-intl; messages in `messages/en.json` and `messages/ja.json`; URLs `/ja/...` and `/en/...`
- **Styling**: Tailwind CSS 4 (`src/globals.css`); dark/light theme via `components/providers/ThemeProvider.tsx`
- **API**: Hono on Cloudflare Workers (`worker/src`)
- **Tests**: Vitest (unit), Playwright (end-to-end)

## Directory structure

```
apps/editor/
├── index.html, vite.config.mts, vitest.config.mts, wrangler.jsonc
├── src/
│   ├── main.tsx, routes.tsx    # entry point and routes
│   ├── pages/                  # Home, Editor, GitHub, Help, Documentation, News, Simple
│   ├── i18n/                   # locale routing and navigation helpers
│   ├── shims/                  # browser stand-ins for Node modules and onnxruntime-web
│   └── globals.css
├── components/                 # auth, dialogs, github, layout, ocr, providers, tei, ui, viewer
├── lib/                        # TEI parsing/editing, GitHub client code, OCR, session
├── messages/                   # en.json, ja.json
├── worker/
│   ├── src/                    # API Worker: app.ts, gh.ts, iiif-proxy.ts, seal.ts, index.ts
│   ├── test/                   # Worker tests and the real-GitHub smoke test
│   └── scripts/                # smoke.zsh, browser-smoke.zsh
├── __tests__/, __mocks__/      # unit tests and module stubs
├── e2e/                        # Playwright tests
├── scripts/                    # copy-ocr-models.mjs, make-demo-mp4.mjs
└── public/                     # static assets
```

## Getting started

Prerequisites: Node.js 18+, pnpm 9.15.2, and a GitHub OAuth App if you want real GitHub sign-in.

```bash
pnpm install        # from the repository root
pnpm dev            # from the repository root or apps/editor; Vite on http://localhost:3000
```

Without the API Worker, GitHub sign-in does not work, but local files can still be opened and edited.

To run the API Worker as well, in a second terminal:

```bash
cd apps/editor
export GITHUB_CLIENT_ID=<your OAuth App client id>
export GITHUB_CLIENT_SECRET=<your OAuth App client secret>
pnpm dev:api        # wrangler dev on http://localhost:8787
```

Vite forwards `/api/auth`, `/api/gh` and `/api/iiif-proxy` to port 8787. `dev:api` generates a random `SESSION_KEY` on each start, so you are signed out when it restarts. Set the OAuth App's callback URL to `http://localhost:3000/api/auth/callback/github`.

To check the site and the API together as they run in production, use `pnpm preview:cf` (builds, then serves everything on http://localhost:8787; the callback URL is then `http://localhost:8787/api/auth/callback/github`).

## Usage guide

### Loading TEI documents

- **Local file**: choose a TEI XML file; it is parsed and shown in the editor.
- **GitHub**: sign in, browse your repositories, and pick a TEI XML file.
- **URL parameters**: `/en/editor?gh_owner=<owner>&gh_repo=<repo>&gh_path=path/to/file.xml&page=1`

### Images

IIIF image URLs are detected automatically. Zoom and pan with the OpenSeadragon controls, and move between pages with the pagination controls.

### Annotations

- **Zones**: enable drawing and draw rectangles on the image. Zones can be moved, resized and deleted.
- **Lines**: add a line, click a line to edit its text and attributes (`type`, `subtype`, `n`, `corresp`), and drag lines to reorder them.

### Saving

- **Download** the TEI document as an XML file.
- **Save to GitHub** to commit it to the repository it came from (you must be signed in).

## API Worker

The Worker (`worker/src`) runs only for `/api/*`:

| Route | Purpose |
|-------|---------|
| `GET /api/auth/signin` | Start GitHub OAuth |
| `GET /api/auth/callback/github` | OAuth callback; sets the session cookie |
| `GET /api/auth/session` | Current session (user name, not the token) |
| `POST /api/auth/signout` | Clear the session |
| `/api/gh/*` | Pass-through to `api.github.com` with the user's token |
| `GET /api/iiif-proxy` | Image proxy |

- The session is kept in a sealed (encrypted) cookie, using `SESSION_KEY`.
- `/api/gh/*` only allows the GitHub calls the app uses (see `worker/src/gh.ts`). Write requests need the `x-tei-editor: 1` header and a same-origin request.
- The old `/api/github/*` routes now run in the browser (`lib/github-routes.ts`, `lib/github-fetch.ts`), calling GitHub through `/api/gh`. The token never reaches the browser.

## Configuration

| Name | Where | Purpose |
|------|-------|---------|
| `GITHUB_CLIENT_ID` | Worker (secret) | GitHub OAuth App client ID |
| `GITHUB_CLIENT_SECRET` | Worker (secret) | GitHub OAuth App client secret |
| `SESSION_KEY` | Worker (secret) | 32 random bytes, base64-encoded; seals the session cookie |
| `APP_ORIGIN` | Worker (`vars` in `wrangler.jsonc`) | Public origin, used for the OAuth redirect and the same-origin check |
| `NEXT_PUBLIC_OCR_MODEL_BASE` | Build time | Base URL of the OCR models. The name is kept on purpose. If unset, models are read from `/models/` |

Never commit secret values. Locally, keep them in 1Password and inject them with `op run`.

## Testing

```bash
pnpm test            # unit tests (Vitest, both projects)
pnpm test:api        # API Worker tests only
pnpm test:watch
pnpm test:coverage
pnpm e2e             # Playwright (also e2e:headed, e2e:report)
pnpm lint            # ESLint
pnpm type-check      # tsc --noEmit
```

Vitest has two projects: `app` (jsdom, for components and `lib`) and `worker` (Node, for the API Worker and browser-side save code). `pnpm smoke:api` and `pnpm smoke:browser` run against real GitHub on a test repository and are for the maintainer only.

## Deployment

One Worker, `tei-iiif-editor`, serves both parts (`wrangler.jsonc`):

- the Vite build in `dist/` is served as static assets, with unknown paths falling back to `index.html`;
- only `/api/*` runs the Worker code, so page loads do not use Worker CPU time;
- the custom domain is `utsushi.ldas.jp`; the former `tei-editor.ldas.jp` redirects to it (same path and query).

The maintainer deploys by hand:

```bash
cd apps/editor
pnpm deploy:cf      # builds without the ONNX models (they are loaded from Hugging Face), then wrangler deploy
```

Merging to `main` does not deploy. The three secrets are set once with `wrangler secret put`.

## Resources

- [React](https://react.dev), [Vite](https://vite.dev), [Hono](https://hono.dev)
- [Cloudflare Workers](https://developers.cloudflare.com/workers/)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [TEI Guidelines](https://tei-c.org/guidelines/)
- [IIIF APIs](https://iiif.io/api/)

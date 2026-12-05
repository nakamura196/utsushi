# Utsushi

*Utsushi* (写し) is the Japanese word for a copy made by hand, as in transcribing a text from the original. Formerly **TEI/OCR Editor** (repository `nakamura196/tei-iiif-editor`, now `nakamura196/utsushi`).

A web-based editor for TEI (Text Encoding Initiative) documents, edited side by side with page images: IIIF (International Image Interoperability Framework) images, ordinary image files, or uploaded photos. It is a Vite + React single-page app, plus one small Hono API Worker for GitHub sign-in. Both are served by a single Cloudflare Worker.

Live site: https://utsushi.ldas.jp (the former address https://tei-editor.ldas.jp redirects there, keeping the path and query)

## Editing modes

The mode is chosen per repository by a `.tei-editor.json` file at its root (`apps/editor/lib/editor-mode.ts`); more modes may be added. Current modes and mode-dependent features include:

- **OCR proofreading** (default, no file needed): correct OCR output line by line over the page image, with regions on the image and browser-side OCR. Route `/editor`.
- **Genetic edition** (`"mode": "genetic"`): transcribe manuscript pages by layer, drawing regions and baselines, one TEI file per page in a folder per book.
- **Book list and status** (`/books`): progress per book, with a status (Not set / Not started / In progress / Done) and who changed it and when. Always on for genetic repositories; OCR repositories with one TEI file per book turn it on with `"books": {"layout": "file-per-book", ...}`.

The top page and the help page list the modes from `apps/editor/lib/editor-modes-catalog.ts`. To add one, see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#adding-a-new-editing-mode).

## Features

- **TEI document editing**: edit lines and zones of TEI XML documents
- **Page images**: IIIF images, ordinary image URLs or uploaded photos; view high-resolution images (OpenSeadragon) and annotate them (Annotorious)
- **Visual annotation**: draw zones on the image and link them to text lines
- **GitHub integration**: open and save TEI files in GitHub repositories after signing in with GitHub
- **Local files**: open a local XML file and download the result, without signing in
- **OCR**: browser-side OCR for page images
- **Languages**: Japanese and English UI (URLs start with `/ja/` or `/en/`)

## Project structure

A pnpm + Turborepo monorepo.

```
├── apps/
│   └── editor/               # Browser app (Vite + React) and API Worker (Hono)
├── packages/
│   ├── shared-types/         # Common TypeScript types
│   └── storage-core/         # Storage abstraction layer
└── docs/                     # Additional documentation
```

## Prerequisites

- Node.js 18 or higher
- pnpm 9.15.2 (set in `package.json`)
- Git

## Quick start

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000. Local files can be opened and edited right away.

GitHub sign-in needs the API Worker and a GitHub OAuth App; see [apps/editor/README.md](apps/editor/README.md) and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Scripts (from the repository root)

- `pnpm dev` - start the dev server (Vite, port 3000)
- `pnpm build` - build all packages and the app
- `pnpm test` - run unit tests (Vitest)
- `pnpm lint` - lint (ESLint)
- `pnpm type-check` - TypeScript type checking

## Packages

- [@tei-iiif-editor/editor](./apps/editor/README.md): the editor (browser app and API Worker)
- [@tei-iiif-editor/shared-types](./packages/shared-types/README.md): common TypeScript types
- [@tei-iiif-editor/storage-core](./packages/storage-core/README.md): storage abstraction layer

## How it works

The browser app talks to GitHub through the API Worker. The Worker handles GitHub OAuth, keeps the session in an encrypted cookie, and forwards `/api/gh/*` calls to `api.github.com` with the user's token. The token never reaches the browser. Page loads are served as static files and do not run the Worker.

## Usage

### Loading TEI documents

1. **From a file**: open a local TEI XML file.
2. **From GitHub**: sign in, then pick a repository and a TEI file.
3. **From a URL**: use query parameters `gh_owner`, `gh_repo`, `gh_path` (and optionally `page`) on the editor page, e.g. `/en/editor?gh_owner=<owner>&gh_repo=<repo>&gh_path=path/to/file.xml`.

### Working with annotations

1. **Create zones**: enable drawing and draw rectangles on the image.
2. **Edit lines**: click a line in the text panel to edit it.
3. **Reorder lines**: drag and drop lines.
4. **Link zones and lines**: associate zones with lines through the `corresp` attribute.

### Saving changes

- **Download**: save the TEI document as a local XML file.
- **GitHub**: commit directly to the repository you opened the file from.

## Testing

```bash
pnpm test             # unit tests
pnpm test:coverage    # with coverage (run in apps/editor)
pnpm e2e              # Playwright end-to-end tests (run in apps/editor)
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the details.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: create a feature branch, make your change with tests, run `pnpm lint`, `pnpm type-check` and `pnpm test`, and open a pull request.

## Documentation

- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): development, tests, deployment
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md): user guide
- [CHANGELOG.md](CHANGELOG.md): recent changes with demo GIFs
- Issues: report bugs and feature requests on GitHub

## Tech

Vite, React, TypeScript, Tailwind CSS, react-router, use-intl, Hono, Cloudflare Workers.

## License

[MIT](LICENSE)

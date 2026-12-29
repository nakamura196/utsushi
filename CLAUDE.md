# CLAUDE.md

## 最初に: あなたは誰の Claude か

このリポジトリは、作業する人ごとに Claude の役割が違う。先に確かめる（`gh api user --jq .login`）。

- **`nakamura196`（中村）以外の人の Claude なら、この節の下は参考として読むだけにし、[`CONTRIBUTING.md`](CONTRIBUTING.md) に従う。**
  - 手伝うのは、作業ブランチを切って Issue の実装・テストを行い、プルリクエスト（PR）を出すところまで。**main は次に本番（東洋文庫の方が毎日使っている）へ出る中身**なので、main への push とマージはしない
  - 1 PR = 1 Issue で変更を小さく保ち、無関係な変更やデプロイ設定（`wrangler.jsonc`・`.github/workflows/`・依存追加）を混ぜない
  - PR 本文に `Closes toyo-bunko/requests#N` / `Fixes ...` は書かず、`Refs toyo-bunko/requests#N` を使う（確認後に依頼者が閉じるため）
  - PR 前に `pnpm test`・`pnpm type-check`・`pnpm lint` をすべて通し、新しい変更にはテストを足す（日英の文言変更は `apps/editor/messages/{ja,en}.json` の両方を更新）
  - GitHub 上の翻刻データ（TEI のリポジトリ）を書き換えない。試すのは CONTRIBUTING.md のとおり手元に取ってきたファイルで
  - `.env*` や鍵のファイルを作らない・中身を表示しない
  - 作業者が `nakamura88` の場合は開発の練習中なので、答えを全部書かず、どこを見ればよいか・どう確かめるかを先に示す
- **`nakamura196` なら、以下すべてに従う**
- どちらか分からないときは、中村以外として振る舞う（できることが少ない側に倒す）

## Project Information

Utsushi (formerly TEI/OCR Editor), an editor for TEI/XML transcriptions over IIIF images, used daily by Toyo Bunko staff.
Production: https://utsushi.ldas.jp/ (one Cloudflare Worker, `tei-iiif-editor`; the internal name stays).
The former address https://tei-editor.ldas.jp/ redirects to the same path and query. Repository: `nakamura196/utsushi`
(formerly `nakamura196/tei-iiif-editor`). Internal identifiers keep the old name on purpose: the package names
`@tei-iiif-editor/*`, the Worker name, and the `.tei-editor.json` config file that data repositories depend on.
Since 2026-11 it is a Vite + React single-page app plus a small Hono API Worker; it used to be Next.js
(history and measurements: `docs/plans/vite-spa.md`, `docs/notes/vite-spa.md`).

## Technology Stack

- **Browser app**: Vite 8, React, react-router, use-intl, Tailwind CSS 4
- **API**: Hono on Cloudflare Workers (`apps/editor/worker/src`)
- **Viewer**: OpenSeadragon + Annotorious; OCR in the browser (NDL koten OCR, Tesseract)
- **Language**: TypeScript; **package manager**: pnpm 9 (workspace + Turborepo)
- **Tests**: Vitest (unit), Playwright (e2e)

## Monorepo Structure

```
apps/editor/
  index.html, src/        # SPA entry, routes (src/routes.tsx), pages (src/pages/), i18n (src/i18n/)
  components/ lib/ contexts/ messages/ public/
  worker/src/             # API Worker: sign-in, GitHub pass-through, IIIF proxy
  worker/test/            # Worker tests (+ smoke tests against real GitHub)
  __tests__/ e2e/
  vite.config.mts vitest.config.mts wrangler.jsonc
packages/shared-types/    # shared TypeScript types
packages/storage-core/    # storage provider interfaces
```

## Important Commands

Root: `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm lint`, `pnpm type-check`.
Husky runs lint, type-check and tests on commit, and the build on push.

In `apps/editor`:
- `pnpm dev` — Vite on :3000; `/api/auth`, `/api/gh`, `/api/iiif-proxy`, `/api/iiif-manifest` are proxied to :8787
- `pnpm dev:api` — the API Worker under `wrangler dev` on :8787 (real sign-in needs `GITHUB_CLIENT_ID` and
  `GITHUB_CLIENT_SECRET` in the environment, via `op run`)
- `pnpm preview:cf` — production-like build, site and API together on :8787
- `pnpm test` (both Vitest projects), `pnpm test:api` (Worker only), `pnpm e2e`
- `pnpm smoke:api`, `pnpm smoke:browser` — save and squash-save against real GitHub on a test repository
- `pnpm deploy:cf` — build and deploy to production. Merging to main does not deploy by itself, so
  **deploy right after every merge to main** (see "Deploy after merge" below).

## How it fits together

- `wrangler.jsonc`: assets from `dist/`, `not_found_handling: single-page-application`,
  `run_worker_first: ["/api/*"]`. Page loads are served as static assets and do not run the Worker.
- Sign-in: GitHub OAuth (`repo`, `read:user`, `read:org`) in the Worker. The token is kept in a sealed cookie
  (`SESSION_KEY`); it never reaches the browser.
- `/api/iiif-manifest` (signed in) reads a IIIF manifest for the browser when the holder's CORS header is broken; `lib/page-image.ts` uses it only after a direct read fails.
- `/api/gh/*` passes calls through to api.github.com with the user's token. Writes need same origin and the
  `x-tei-editor: 1` header (CSRF).
- The former `/api/github/*` routes now run in the browser (`lib/github-routes.ts`, called by
  `lib/github-fetch.ts`) through an Octokit pointed at `/api/gh`. Directory listings fall back to the tree API
  past GitHub's 1,000-entry cap.
- Worker secrets (names only): `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_KEY`.
  A new `SESSION_KEY` signs everyone out once.
- Editor modes: `/editor` reads the nearest `.tei-editor.json`, from the opened file's folder up to the repository root
  (`lib/editor-mode.ts`; paths in it are relative to its folder; `/books?folder=` and `/github` look up the same way;
  `src/pages/EditorModeSwitch.tsx`). No file = the OCR editor. Plan: `docs/plans/editor-modes.md`.
  The top page and `/docs` list the modes from `lib/editor-modes-catalog.ts` (texts under `Modes.<id>` in the messages;
  the documentation itself is Markdown, one file per topic and language, under `apps/editor/content/docs/`, read by `lib/docs.ts`;
  `/help` and `/documentation` redirect to `/docs`);
  adding a mode: `docs/DEVELOPMENT.md`, "Adding a new editing mode".
- Book view (genetic repositories only): `/books` (`src/pages/Books.tsx`, `lib/books.ts`, `lib/book-store.ts`).
  Adding pages writes the TEI, any uploaded image and `book.json` in one commit (`lib/github-commit.ts`).
- Book list for OCR repositories (one TEI file = one book): `.tei-editor.json` `"books": {"layout": "file-per-book", "dir", "index"}`
  (`booksConfigOf` in `lib/editor-mode.ts`). `/books` then reads only the index file (`lib/ocr-books.ts`,
  `readBooksIndex`), read only. The index is built locally with `pnpm books-index <checkout>` (`apps/editor/scripts/books-index.ts`,
  `--check` to verify). The OCR editor's "Book status" selector commits `revisionDesc/@status` (a start-tag edit) and
  the index entry in one commit (`setFileBookStatus` in `lib/book-store.ts`). Plan: `docs/plans/ocr-books.md`.
- Status history (both layouts): each status change adds one `change[@type="status"]` to `revisionDesc`, newest first (first inside
  `listChange`, else first inside `revisionDesc`); nothing is replaced, and "the latest change" is the first one
  (`lib/status-change.ts`). Written by `setFileBookStatus` (OCR; the new file may differ only in the `<revisionDesc` start tag and one
  inserted line, `assertOnlyStatusEdit`) and `savePage` (genetic; `GePage.statusChanges` keeps the list so pages round-trip). Shown by
  `components/books/StatusChangeLabel.tsx` (latest) and `StatusHistoryButton.tsx` (all). The OCR index (version 2, version 1 still read)
  has `statusBy` / `statusAt` and `stages: {<statusId>: {by, at}}` = the latest change that set each status; `scripts/books-index.ts`
  rebuilds both from the files. The status with `credit: true` gets a column, a person filter and CSV columns in the OCR book list.
  Plans: `docs/plans/status-by.md`, `docs/plans/workflow-status.md` (b).
- Status list per folder: `.tei-editor.json` may have `"statuses": [{id, label, credit?}]` (`parseModeConfig`, `workflowStatusesOf` in
  `lib/editor-mode.ts`; pure helpers in `lib/workflow-statuses.ts`, labels in `lib/use-status-labels.ts`). Default = todo / in-progress /
  done with the messages' labels. The last status is "finished"; a value not in the list is shown as unknown and never rewritten.
  The book list's "Download CSV" is `lib/books-csv.ts`. Plan: `docs/plans/workflow-status.md` (Stages 1–4 built).
- Bookmark (Stage 3): `lib/bookmarks.ts` keeps the page and selected line per repository+branch+file in `localStorage` only (latest 500 books);
  the OCR editor offers "continue from page N" when the link has no `page` (never jumps by itself), and the OCR book list shows a "Continue" link.
- Assignee (Stage 4, off unless `"assignment": true` in `.tei-editor.json`): `change[@type="assignment"]` history in `revisionDesc` (`lib/assignment-change.ts`; shares
  the insert-only logic of `lib/status-change.ts`), index `assignee`, `setFileBookAssignments` (`lib/book-store.ts`) writes any number of books + the index in one commit;
  `AssigneeChooser` (collaborators from `lib/collaborators.ts` + free text) on the OCR book screen and in the OCR book list (bulk). OCR layout only.
- Per-canvas workflow (Stage 5b): `change/@target="#<surface xml:id>"` on status/assignment changes (none = whole book; `lib/canvas-workflow.ts`, `setFileCanvasEdits`/`setPageEdits` in `lib/book-store.ts`);
  one canvas list for both layouts (`components/books/CanvasTable.tsx`, `/books?file=` for OCR). The status control in the editor (the "Status" panel in the OCR editor, header in the genetic one) writes to the file it has open: in the OCR editor that is
  the whole book (`setFileBookStatus` also overrides per-page statuses), in the genetic editor one page; the OCR shelf number still opens the editor ("Pages" opens the canvas list).
  E2E tour: `e2e/stage5-tour.spec.ts` with `e2e/support/mock-github.ts`.
- Genetic editor (Stages 3a–3d: view; edit text, tags, notes, order; draw, reshape, delete; undo; save; layers): `src/pages/GeneticEditor.tsx`,
  `lib/ge-profile.ts` (GE Editor TEI profile v1: read, write, round-trip check; a page that does not round-trip must
  never be saved), `lib/ge-edit.ts`, `lib/ge-shape.ts` (drawing geometry), `lib/ge-view.ts`. `savePage` (`lib/book-store.ts`) writes only if the file on
  GitHub is still the one opened.
- Branches: an optional branch comes from the URL (`branch` on `/github` and `/books`, `gh_branch` on `/editor`;
  both are accepted as aliases). Every read passes it as `ref`, every write as `branch` (`GitHubFileRef.branch`,
  `commitFiles`, squash save); empty means the default branch, which is the daily production use and must not change.
  A dialog that can write into any repository applies the branch only to the same repository
  (`lib/branch-target.ts`). **Any new read or write path must carry the branch**; there is no fallback to the default.
- `NEXT_PUBLIC_OCR_MODEL_BASE` is still the name of the OCR model base URL (set by `build:cf`).

## Internationalization

Locales `ja` and `en`; URLs `/ja/...`, `/en/...`; `/` picks one from the browser languages
(`src/i18n/routing.ts`). Messages in `apps/editor/messages/{en,ja}.json`.

## Testing

- Vitest projects (`vitest.config.mts`): `app` (jsdom, stubs in `__mocks__/` wired as aliases,
  `vitest.setup.js`) and `worker` (Node, no stubs)
- Playwright e2e in `apps/editor/e2e/`; the signed-in specs are skipped unless the API Worker is running
- Lint: ESLint 9 with the legacy `.eslintrc.json` (eslint:recommended, @typescript-eslint, react-hooks)

## Deploy after merge

A merged PR is not live until it is deployed. On 2026-12-06 a fix (#123) was reported to the client as
"live" while it was still an open PR, because the TODO said "merged and deployed". To keep that from happening:

1. **Whoever merges a PR to main deploys it in the same session**, without waiting to be asked.
   Deploy from a clean worktree of `origin/main`
   (`git worktree add --detach ../tei-iiif-editor.worktrees/deploy origin/main`, `pnpm install --frozen-lockfile`,
   then `pnpm deploy:cf` in `apps/editor`). A working checkout may hold untracked large files
   (`public/models-ndl-lite/`) that fail the deploy with "Asset too large".
   If Claude Code's permission check blocks the deploy, stop and give nakamura196 the exact one-line command
   to run (`! cd <worktree>/apps/editor && pnpm deploy:cf`) in the same reply as the merge report.
2. **Check production, not the build.** Fetch the JS from https://utsushi.ldas.jp and grep it for a string the PR
   added (for example a new message in `messages/ja.json`). Only then call it deployed.
3. Record the version ID and the rollback target in `docs/notes/vite-spa.md`.
4. Never tell users or the client that a change is live, and never mark it done in a TODO, until step 2 passes.
   "Merged" and "deployed" are separate states; write down which one is true.

## Rollback

`wrangler rollback <version> --name tei-iiif-editor`. Version IDs of each production deploy are recorded in
`docs/notes/vite-spa.md`.

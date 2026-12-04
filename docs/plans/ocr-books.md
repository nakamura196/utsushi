# Plan: book list and status for OCR correction

Status: design, 2026-12-01; Stage 1 implemented 2026-12-03. Follows `editor-modes.md` (Stages 1–3).

## Why

Correctors of OCR output want what the genetic mode already has: a list of books with their progress, and a
"proofread" mark on each book, while keeping the OCR correction screen. Today the book list (`/books`) opens only
with `"mode": "genetic"`, which also switches the editing screen, and it expects one folder per book with a
`book.json` and one TEI file per page.

The first repository is `toyo-bunko/toyo_urenja_tei` (private), and its layout is different.

## The data as found (2026-12-01)

- `docs/<case>-<volume>.xml`: 2,397 files. **One file is one book** (函冊); pages are `<pb>` / `<surface>` inside it.
  `001-01.xml` has 111 pages and is about 470 KB.
- The manifest URL is in `teiHeader//idno[@type="URI"]` and `facsimile/@sameAs`; the title in `titleStmt/title`;
  the shelf number in `idno[@type="函册次"]`.
- `revisionDesc` exists (e.g. "画像と照らして校正した。" with a date range) but has no `@status`.
- Other names: `054-05_1_.xml` / `_2_`, `248-07(1).xml` / `(2)`, `332.xml`; working copies under `docs/proofread/`
  and `docs/diff/` (020-0x).
- Other tools read these files directly (the `Snakefile` build, the u-renja site, the OCR re-reading scripts).

## Decision: follow the existing layout, no `book.json`

Moving to `<book>/book.json` + one file per page would mean 2,397 folders and splitting every file into pages, and
would break every tool above. Instead the editor learns a second layout: **one TEI file = one book**.

Decided with the project lead (2026-12-01):

- **Status is per book first.** Per-page status is a later step, if correctors ask for it.
- **Unusual names count as books** (`054-05_1_`, `248-07(1)`, `332`). Subfolders (`proofread/`, `diff/`) are not
  listed.

## Design

### Configuration

```json
{ "mode": "ocr", "books": { "layout": "file-per-book", "dir": "docs", "index": "books-index.json" } }
```

- `mode` stays `ocr`, so the OCR correction screen is unchanged.
- `books` turns on `/books`. `dir` is listed without recursion, which leaves out `proofread/` and `diff/`.
- `layout: "folder-per-book"` (today's genetic layout) stays the default when `books` is used by genetic repositories.

### Where status lives

The book file's `revisionDesc/@status`, with the genetic values (`todo` | `in-progress` | `done`). The file is the
source of truth; the index below is only a cache.

Writing the status must not change anything else in the file. It is a text edit of the `<revisionDesc` start tag
(add or replace the attribute), not a re-serialisation, and the result is checked: the file after the edit differs
from the file before only in that tag. The OCR editor today never touches `revisionDesc`.

### Index for the list

Opening each file to draw the list would read about 1 GB. One index file at the repository root:

```json
{ "version": 1,
  "books": { "001-01": { "file": "docs/001-01.xml", "title": "…", "manifest": "https://…/001-01/manifest",
                         "pages": 111, "status": "done", "updated": "2026-12-01T00:00:00Z" } } }
```

- **Built once by a script** (`scripts/books-index.ts`, run locally, not in GitHub Actions: the organisation's
  Actions minutes run out). Run again whenever files are changed outside the editor (bulk OCR PRs etc.).
- **Kept up to date by the editor:** a save that changes a book's status writes the book file and the index entry in
  one commit (`commitFiles` already commits several files). The index is read fresh just before the commit and only
  that book's entry is replaced, so two people saving different books do not overwrite each other.
- **Drift is shown, not hidden:** when a book is opened and its file's status differs from the index, the list marks
  it and the next save corrects the entry.

### Screens

- `/books`: shelf number, title, pages, status; filter by status; counts per status at the top.
- OCR screen: a status selector in the header for the whole book. Saving the text and changing the status can be one
  commit.

## Open questions

- **Initial status: decided 2026-12-01.** Every book starts unset ("not set" in the list), including the many files
  that already record "画像と照らして校正した。": whether that note means the whole book is finished cannot be
  checked here, so the correctors set the status themselves. The index script never writes `@status` into files.
- Checked: the `Snakefile` reads only `docs/<parent>.xml`, so a root `books-index.json` does not reach it. The
  u-renja site's publish workflow (`publish.yml`) runs only by hand for given book IDs, and `test.yml` only on pull
  requests, so neither reads the index and pushing a branch starts nothing (checked 2026-12-03).

## Stages

1. Config parsing (`books` in `.tei-editor.json`), the index script, `/books` for `file-per-book` (read only).
2. Status selector in the OCR screen; the start-tag edit with its check; index update in the same commit.
3. (If asked) per-page status, e.g. `<change target="#page-3" status="done">` in `revisionDesc`.

The data repository gets `.tei-editor.json` and `books-index.json` on a branch first, as planned in the request.

## Stage 1 as built (2026-12-03)

- `.tei-editor.json`: `books` may be `true` (folder-per-book) or an object. `file-per-book` needs `"mode": "ocr"` and
  `folder-per-book` needs `"mode": "genetic"`; any other pairing is a config error, so the folder-per-book view
  (which writes `book.json`) can never open on an OCR repository. Defaults: `dir` = repository root,
  `index` = `books-index.json`.
- Index format: one book per line, in natural shelf-number order, so a status change in Stage 2 is a one-line diff.
  `pages` counts `facsimile/surface`, or `text//pb` when there are no surfaces. `updated` is the last commit touching
  the file (one `git log` pass); in a shallow clone it is left out, since every book would get the same date.
- Run on the full `toyo_urenja_tei` main (shallow clone): 2,389 books directly under `docs/`, about 55 s, index
  584 KB. All 2,389 are "not set". 634 books have 0 pages: their `<body/>` is empty (no OCR text yet), shown as
  "no text yet" in the list.
- The list reads an index over 1 MB through the blob API (the contents API returns no content past 1 MB).
- `/books` for file-per-book: counts and a progress bar by status, filter by status (including "not set"), search
  by shelf number or title, a table linking each book to the OCR editor on the same branch. Nothing is written.

## Stage 2 as built (2026-12-03)

- OCR screen: a "Book status" selector (not set / not started / in progress / done) among the header actions, shown
  only for a file directly in `dir` of a `file-per-book` repository, opened on the repository and branch whose
  `.tei-editor.json` was read (`lib/book-status-target.ts`). Desktop width only, like the other header actions.
- Choosing a value commits at once, separately from the text: one commit (`Set status of docs/001-01.xml to done`)
  with the book file and the index (`setFileBookStatus` in `lib/book-store.ts`). Both are read at the branch head
  just before the commit. The book file changes only in the `<revisionDesc` start tag (`setRevisionDescStatus` in
  `lib/ocr-books.ts`): exactly one start tag inside `teiHeader`, text outside it unchanged, well-formed after the
  edit, and it reads back with the new status; anything else is refused and nothing is written. The book's index
  entry is rebuilt from the edited file (title, manifest, pages, status), `updated` = now; other entries are kept.
  A file already at that status only corrects a stale index entry; nothing at all is committed when both agree.
- Why not one commit with the text, as first planned: the text save is the daily production path (contents API with
  squash of consecutive saves), and folding the status into it would have changed that path. The status commit has
  two files, so the squash save never folds it away.
- The OCR editor writes the whole file on every text save from the header it read at open. The committed status is
  therefore kept beside the document (outside the undo history, so undo never restores the old status) and written
  into the header on every later save, download or "save as" of the same document.
- `commitFiles` now reads files over 1 MB through the blob API (the contents API returns them empty), so a large book
  file is never taken as empty.
- Not done: the list does not mark drift between a file and its index entry; setting the status corrects the entry.
- Checked against real GitHub with `pnpm smoke:ocr-books-status`. It works on a throwaway branch copied from
  `books-list` and deletes it afterwards. The checks: the commit changes one line of `docs/001-01.xml` and one line
  of `books-index.json`, a later text save keeps the status, and the list shows the book as in progress.

## Who and when (2026-12-04)

A status change also writes who and when into the book file and the index (`statusBy`, `statusAt`).
Shared with the genetic pages: `docs/plans/status-by.md`.

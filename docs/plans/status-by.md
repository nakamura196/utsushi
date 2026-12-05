# Plan: who last changed a status, and when

Status: built 2026-12-04 (one PR); the single replaced record became a history on 2026-12-05 (workflow-status.md, Stage 2). Shared by the OCR book list (`docs/plans/ocr-books.md`) and the genetic book
view (`docs/plans/editor-modes.md`, `docs/plans/genetic-baselines.md`).

## Why

Correctors asked to see who set a book or page to "in progress" or "done", and when, without opening GitHub.
Both lists need it: the Toyo Bunko OCR books (one TEI file per book, status per book) and Iida-san's
genetic edition (one TEI file per page, status per page).

## Decision: record it in the TEI, read it where the status is read

Every status change writes one element into the file's `revisionDesc`, replacing the earlier one:

```xml
<change type="status" status="done" when="2026-12-03T05:12:34Z" who="https://github.com/editor1"/>
```

- `@who` is the GitHub account of the signed-in person (the same person who authors the commit).
  A cleared status ("not set") is a record without `@status`.
- Only the latest record is kept; the history is in Git. The genetic writer already treats
  `change[@type="modified"]` the same way.
- TEI allows `revisionDesc` to hold either `change` elements or a `listChange`, not both. The Toyo Bunko files use
  `listChange`, so there the record goes first inside it; otherwise first inside `revisionDesc`.
- One module for both layouts: `lib/status-change.ts` (read from DOM, write as text, read and write in the
  xml2js header the OCR editor keeps). One display component: `components/books/StatusChangeLabel.tsx`.

Rejected: reading it from the commit history ("Set status of …" commits). The OCR list would need one GitHub API
call per book (2,389 books; slow and against the rate limit), and in the genetic editor a status change is saved
together with the page's other edits ("Edit …"), so a commit does not say when the status changed. A record in the
file also survives without the editor and without the Git history.

## Where it is written

- **OCR (file-per-book):** `setFileBookStatus` adds the record in the same commit as the `@status` edit, only when
  the status really changes. The book file now changes in two places, both inside `revisionDesc` (the start tag and
  the record); the check refuses anything else. The index entry gets `statusBy` and `statusAt`, so the list still
  reads only the index. The OCR editor keeps the record beside the committed status, so a later text save
  (which rewrites the whole header from xml2js) writes it back.
- **Genetic (folder-per-book):** `savePage` compares the page's status with the file as opened; if it differs, the
  record is written with the save. A text-only save keeps the existing record. The record is part of the profile
  model (`GePage.statusChange`), so pages keep round-tripping and stay editable.

## Where it is shown

- OCR book list: a "Status last changed" column, and a sort "recently changed status first".
- Genetic book list: on each book card, the latest record among its pages (the list already reads every page).
  Genetic book page: on each page card.
- Both editors: next to the status selector.
- Statuses set before this change have no record and show "—".

## Checked

- Unit tests: `__tests__/lib/status-change.test.ts` (text edit on the Toyo Bunko file shape, replacement, direct
  `change`, empty `revisionDesc`, refusals, xml2js save and reopen, genetic round trip, book view summary) and the
  updated `setFileBookStatus` and `savePage` tests in `__tests__/lib/book-store.test.ts`.
- Real GitHub, 2026-12-04: `pnpm smoke:ocr-books-status` (throwaway branch from `books-list`, deleted afterwards:
  the book file changes by +2/−1 lines, the index by one line, the record survives a text save, the list shows the
  login and sorts the book first) and `pnpm smoke:genetic` (setting a page to done records the login; a text-only
  save before that wrote no record). `pnpm smoke:books` still passes.

## Not done / to watch

- The genetic book list has no index; it reads every page. If a repository grows to hundreds of pages, add an index
  like the OCR one and copy `statusBy` / `statusAt` into it.
- The data repository's `scripts/header/add_header.py` rebuilds `revisionDesc` from `history.tsv`. Run on a book with a
  status, it would drop both `@status` and the record. Check before running it again on corrected books.

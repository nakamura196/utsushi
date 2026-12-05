# Plan: a workflow each project defines, kept in the TEI

Status: design, 2026-12-05. Extends `status-by.md` (who last changed a status) and `ocr-books.md` (book list for
OCR repositories). Applies to both book layouts (file-per-book and folder-per-book).

## Why

The first users of the OCR book list (Toyo Bunko, 酉蓮社 TEI) replied on 2026-12-05. They manage the same work today
in a Google spreadsheet and would move it into the editor if four things were possible:

1. Their stages are not ours. They want "ready" (the XML has been prepared and replaced, so correcting may start)
   instead of "not started", and a check by the project lead after the corrector's "done".
2. (A report that "status last changed" does not show. Probably books whose status was never changed; to be
   reproduced on `books-list`, not a design question.)
3. A bookmark, to resume correcting a book where they stopped.
4. Credit. Correctors are paid per book. When the lead checks a book, the "last changed by" becomes the lead, and the
   record of who did the work is gone.

The editor should serve projects that never had a spreadsheet, so none of this may be Toyo Bunko specific. Decided
with the project owner (2026-12-05), points (a)–(e):

- (a) The status names and their order are set per repository (per folder) in `.tei-editor.json`.
- (b) Status changes are kept as a history (one `change` per change), not replaced. Who set a book to "done" survives
  the lead's check and is the basis of credit. The list shows both the last change and the worker.
- (c) An assignee is optional, for projects that hand out work.
- (d) The bookmark is kept in the browser (per person, per book; no commits).
- (e) The list can be exported as CSV, so payment and other tallies are done in each project's own spreadsheet.

Without (a), a project must adopt our three names or keep its spreadsheet. Without (b), the credit of a corrector
is lost the moment someone else changes the status, which is exactly what point 4 reports. Without (e), each
project would ask for its own report screen.

Claim candidate: workflow information (status, who, when, assignee) is kept in the TEI `revisionDesc` instead of a
separate table, so the data and its production record travel together and survive the editor
(evidence to be gathered when Stage 2 runs on the first private data repository).

## (a) Statuses defined in `.tei-editor.json`

```json
{
  "mode": "ocr",
  "books": { "layout": "file-per-book", "dir": "docs" },
  "statuses": [
    { "id": "todo",        "label": { "ja": "準備済",   "en": "Ready" } },
    { "id": "in-progress", "label": { "ja": "作業中",   "en": "In progress" } },
    { "id": "done",        "label": { "ja": "作業完了", "en": "Work done" }, "credit": true },
    { "id": "checked",     "label": { "ja": "確認済",   "en": "Checked" } }
  ]
}
```

- `id` is what is written in `revisionDesc/@status`: `^[a-z][a-z0-9-]*$`, unique. `label` is a string or a
  `{ja, en}` object (a missing language falls back to the other, then to the id).
- The order is the order of the stages: the selector, the counts and the progress bar follow it. The last status is
  "finished" for the percentage.
- `credit: true` (at most one status) marks the status whose setter is the worker: the list gets a column with who
  set it and when, and the CSV has it (see (b)). No `credit` means no such column.
- No `statuses` = today's three (`todo` / `in-progress` / `done`, today's labels). Existing repositories and the
  genetic edition of Rousseau are unchanged.
- "Not set" (no `@status`) stays as it is, outside the list: for Toyo Bunko it means "not yet prepared".
- Toyo Bunko keeps the ids it already uses and only renames them, so nothing already written becomes invalid; it
  adds one new id, `checked`.
- Found by the nearest config, like the mode (`editor-mode.ts`, "Per-folder configuration"). Parsed and validated
  in `parseModeConfig`; a bad list is a config error (the editor refuses to open, as for any bad config).

A value in a file that is not in the list (a renamed or removed id, a typo from another tool) is shown as it is,
marked "unknown status", counted apart, and never rewritten unless someone chooses a new status. Today the index
parser throws on an unknown status; it must accept any id.

Genetic only: a page with no status is counted as "in progress" when it already has signs
(`effectivePageStatus`). That guess uses our ids, so it applies only with the default list.

Rejected:
- Labels only, with fixed ids. Toyo Bunko needs a fourth stage.
- Status ids in Japanese (`準備済`). They are written into every TEI file; a later rename of the label would then
  mean rewriting files. Ids stay stable, labels are free.
- Per-status colours in the config. The colour is taken from the position in the order; add a `color` key later if
  someone asks.
- Restricting who may set a status (e.g. only the lead may set "checked"). The editor cannot enforce it (anyone with
  write access can edit the file), and a UI-only lock gives a false sense of control. The history in (b) shows who
  did it instead.

## (b) A history of status changes

Today one `change[@type="status"]` is replaced on every change. From now on each change adds one, newest first:

```xml
<listChange>
  <change type="status" status="checked" when="2026-12-20T02:10:00Z" who="https://github.com/lead"/>
  <change type="status" status="done" when="2026-12-18T07:31:12Z" who="https://github.com/corrector"/>
  <change type="status" status="in-progress" when="2026-12-10T01:02:03Z" who="https://github.com/corrector"/>
  <change …>画像と照らして校正した。</change>
</listChange>
```

- Inserted at the same place as today (first inside `listChange`, else first inside `revisionDesc`), so "the first
  status change" is still the latest one and files written by the current version read the same.
- One line added per change; nothing else in the file changes. The check in `setFileBookStatus` becomes: the file
  differs from the file before only in the `<revisionDesc` start tag and one inserted line.
- Growth: a book goes through about 4–8 changes, under 1 KB. Not a concern next to 470 KB book files.
- A cleared status is still a change without `@status`.
- Genetic: `savePage` adds a change when the page's status differs from the file as opened (today it replaces).
  `GePage` keeps the list (`statusChanges`), so pages still round-trip.

The index (OCR) keeps what the list needs, not the whole history:

```json
"001-01": { …, "status": "checked", "statusBy": "lead", "statusAt": "2026-12-20T02:10:00Z",
            "stages": { "in-progress": { "by": "corrector", "at": "…" },
                        "done": { "by": "corrector", "at": "2026-12-18T07:31:12Z" },
                        "checked": { "by": "lead", "at": "…" } } }
```

`stages` holds, for each status, the latest change that set it. If a book is sent back (checked → in progress → done
again), the latest "done" counts. `stages` is filled for every status, not only the `credit` one, so changing
`credit` in the config needs no index rebuild. Index `version` goes to 2; the reader accepts 1.
`scripts/books-index.ts` reads the history from the files, so a rebuilt index loses nothing.

Shown:
- OCR list: "Status last changed" (as today) and, when a status has `credit`, a column named after it
  ("作業完了: corrector, 2026-12-18"). Filter by that person.
- Book screen (both modes): next to the selector, the last change; a small "history" pop-up lists all changes.
- Genetic book list and page cards: as today, the latest change.

Rejected:
- History from Git commits. Same reasons as in `status-by.md` (one API call per book; in the genetic editor the
  status is saved with other edits).
- A separate `change[@type="credit"]` written when a book is set to "done". It duplicates the history and needs its
  own rules when a book is sent back.

## (c) Assignee (optional)

Turned on per repository: `"assignment": true` in `.tei-editor.json`. Off by default; the screens show nothing of it.

```xml
<change type="assignment" when="2026-12-09T00:00:00Z" who="https://github.com/lead"><name ref="https://github.com/corrector"/></change>
```

- `@who` is who assigned (as for status changes); the assignee is the `name` inside: `@ref` for a GitHub account,
  or text for someone without one (`<name>山田</name>`). An empty change clears the assignment.
- Kept as a history like (b); the latest one is the current assignee. Index: `assignee`.
- Set from the book screen, and from the list for several books at once (one commit, all files and the index), since
  handing out work is done many books at a time. The choices are the repository's collaborators (GitHub API, needs
  push access, which every assigner has) plus free text.
- Assigning does not change the status, and setting a status does not change the assignee.

Credit still comes from (b) (who set "done"), not from the assignee: the assignee is the plan, the history is what
happened. The CSV has both, so a project can compare them.

## (d) Bookmark in the browser

- Saved in `localStorage` when the corrector moves within a book: the page (canvas id) and the selected line, with
  the time. Key: repository, branch, file. Only the latest 500 books are kept.
- On opening a book without a page in the URL, the editor offers "continue from page 37 (2026-12-18)"; it does not
  jump by itself, so a deep link or a colleague's link is never overridden.
- The book list shows "continue" next to books with a bookmark.
- Nothing is committed, so no one else sees it and it does not travel to another computer. That is the price of
  not adding a commit for every page turn; say so in the help.

Rejected: a bookmark in the TEI or in the index. A commit per page turn would flood the history and collide between
correctors.

## (e) CSV export

- A button on the book list: "Download CSV". It exports the rows as filtered and sorted on screen, from the index
  (OCR) or the pages already read (genetic); no extra API calls.
- Columns (OCR): shelf id, file, title, pages, status id, status label, last changed by, last changed at, then for
  each status `<label> by` / `<label> at`, assignee (when on), last commit date, link to the editor.
- Genetic: one row per page (book, page, status, …), since status is per page there.
- UTF-8 with BOM (Excel opens it without garbled Japanese), RFC 4180 quoting, times in ISO 8601 UTC plus a local
  column, file name `<repo>-books-YYYYMMDD.csv`.

## Stages (one PR each, in this order)

1. (a) statuses from the config + (e) CSV. No change to the TEI written. Toyo Bunko can rename "not started" to
   "ready" and add "checked" by editing `.tei-editor.json` on `books-list`.
2. (b) history: append instead of replace, index v2 with `stages`, the `credit` column, the history pop-up.
   Rebuild `books-index.json` on `books-list` with the new script.
3. (d) bookmark.
4. (c) assignee, after the Toyo Bunko lead has used 1–3 and confirms it is wanted.

Each stage: unit tests, the existing smoke tests on real GitHub (`smoke:ocr-books-status`, `smoke:genetic`,
`smoke:books`) extended to the new behaviour, documentation (`content/docs`, ja and en) and a news item.

## To watch

- The first private data repository's `scripts/header/add_header.py` rebuilds `revisionDesc`; with a history it would drop all of it.
  Before Stage 2 ships, make that script keep `change[@type="status"]` and `change[@type="assignment"]`, or stop
  running it on books that have them.
- Two people changing the status of the same book at the same moment: both read at the branch head before the
  commit (as today), so the second commit fails and is retried with the first change in place. Unchanged by this
  plan, but the history makes the order visible.
- The genetic book list reads every page; with histories the pages grow by a few lines each. Still small.

## Stage 1 as built (2026-12-04)

(a) statuses from the config and (e) CSV. Nothing written to the TEI changes except that any configured id can now
be written to `revisionDesc/@status`.

- `statuses` is parsed in `parseModeConfig` (`lib/editor-mode.ts`); every rule above is a `ModeConfigError('invalid-config')`.
  `label` is required (a string, or an object with a non-empty `ja` and/or `en`, no other keys). `credit` is parsed and
  checked (boolean, at most one true) but nothing reads it yet. `workflowStatusesOf(config)` gives the effective list.
- `lib/workflow-statuses.ts` (pure): the type, the default list, label resolution, tally, "finished" (= last of the list),
  stage by position (colours). `lib/use-status-labels.ts` gives screen labels. The default list has no `label`, so its
  names still come from the messages `Books.statusTodo` / `statusInProgress` / `statusDone`.
- The list reaches each screen from the same nearest-config lookup that decides the mode: `FileBookList` / `BookList` /
  `BookPage` get it from `Books`, the OCR editor through `books.statuses` (`EditorBooks`), the genetic editor from its `config`.
  A nearer config without `statuses` has the default three; it does not inherit.
- Values not in the list: the index parser (`parseBooksIndex`) and the TEI readers accept any string; the screens show
  `<id> (unknown status)`, count them apart (own filter, shown only when there are some), and write nothing unless
  another status is chosen (the selector's extra option for it is disabled). Consequence: `BookFileSummary.unknownStatus`
  is gone, and a genetic page with a status outside the default three is no longer opened read-only; it round-trips as written.
- Writers (`setRevisionDescStatus`, `setPageStatus`) check only the id pattern, not membership of the list.
- Genetic inference (signs, in progress) applies only with the default list; with another list a page without status is "not set".
- Counts and the bar: `tallyStatuses`; percentage = last status / all. The bar has one segment per status after the first
  (last green, those between amber). With the default list the old summary messages are used unchanged; with another list
  `progressSummaryStage` etc. name the last status.
- CSV: `lib/books-csv.ts` (pure, tested), button on both lists. OCR: the rows as filtered and sorted, from the index only.
  Genetic: one row per page already read (the list reads at most 200 pages, so the button waits for them and says so
  when capped). Header names are fixed English; `status_label` follows the screen language; unknown statuses keep their id
  and have an empty label. Fields starting with `= + - @` get a leading `'` (spreadsheet formula injection), plain numbers excepted.
- Decisions the plan left open: reserved filter keys (`all`, `unset`, `__unknown`) are internal, so a status may be named
  `all`; `scripts/books-index.ts` does not read the config and prints counts per id as written; the per-status `by`/`at`
  columns, assignee, local-time column and last-commit column of the CSV are Stage 2/4.
- Checked in a browser on 2026-12-04 (local dev server, signed out, the sample repository's files served from a local
  checkout with four statuses): list, filters, bar, CSV in both languages (BOM, labels follow the language), the OCR
  editor's selector (an unknown value shows as a disabled "(unknown status)" option). With four stages "in progress"
  and "done" were the same amber, so the statuses between the first and the last now take amber, sky, violet in turn
  (`middleRankOf` in `lib/workflow-statuses.ts`, `components/books/status-tones.ts`); the default list is unchanged.

## Stage 2 as built (2026-12-05)

(b) history, index v2 with `stages`, the credit column, the CSV columns, the history pop-up.

- Writing (`lib/status-change.ts`): `setStatusChangeText` only inserts (first inside `listChange`, else first inside
  `revisionDesc`, an empty `<revisionDesc/>` is opened); it also checks that the earlier records read back unchanged.
  `readStatusChanges` returns all records in file order; `readStatusChange` is the first. `latestPerStatus` builds `stages`.
- OCR check: `setFileBookStatus` runs `setRevisionDescStatus` (start tag), `setStatusChangeText` (one line), then
  `assertStatusEdit(before, after, change)` (`lib/ocr-books.ts`): take the one line out of the new file (with its
  whitespace, at most two line breaks) and what is left must equal the old file except for the start tag. Anything else
  throws before the commit. The status is only written, and a record only added, when the status really changes.
- OCR editor keeps `changes: StatusChange[]` (all records committed in the session, newest first) instead of one, and
  `withHeaderBookStatus` puts them in front of the header's own records, skipping any the header already has (compared by
  their XML), so repeated saves never double a record and a second change before a text save is not lost. Also fixed: after
  "save to a new location" the override used to drop its record; it now keeps them.
- Genetic: `GePage.statusChange` became `statusChanges` (a list, newest first). `savePage` puts a new record in front when
  the status differs from the opened file. Files with 0 or 1 record round-trip as before. `PageSummary.statusChange` (the
  latest) is unchanged for the book view.
- Index: `BOOKS_INDEX_VERSION` is 2, versions 1 and 2 are read. `stages` is `{ [statusId]: { by?, at } }`; `by` is left out
  when `@who` names nobody. A status write rebuilds the entry from the file, so `stages` is always complete for that book.
  Consequence: the first status write on a version 1 index rewrites the file as version 2 with `stages` only for that book;
  the others fill in when the index is rebuilt with `pnpm books-index`. Until then their credit cell shows "—".
- Credit column: `FileBookList` shows a column named after the `credit` status (from `stages`, with `StatusChangeLabel`) and a
  drop-down of the people found there. CSV: `ocrBooksCsvHeader(ids)`; `<id>_by` / `<id>_at` for every status of the list, ids
  not labels, between `status_changed_at` and `editor_url`. The genetic CSV is unchanged (one row per page, latest change).
- History pop-up: `components/books/StatusHistory.tsx` (button with the number of records, a dialog with label, who, when),
  in `BookStatusSelect` (OCR) and next to the page status in `GeneticEditor`. It shows the saved records, not an unsaved status.
- Differs from or adds to the plan: the plan said the genetic round trip and the OCR check; both as written. The CSV
  column header names are the status ids (`done_by`), not `<label> by`, so a rename of a label does not break a sheet
  (consistent with Stage 1's decision on fixed English headers). Not done: the data repository's `add_header.py` (see
  "To watch"), and "filter by that person" is a drop-down above the table, not a typed search.
- Smoke tests on real GitHub (2026-12-05): `smoke:ocr-books-status` (two changes, two text saves, history pop-up; the
  source index was version 1, so its version line changed too), `smoke:genetic` and `smoke:ocr-books` pass.
- Order of release: an editor before this change reads only version 1 and refuses a version 2 index. Deploy first, then
  rebuild the index of a data repository with `pnpm books-index`; a tab left open on the old version shows the error
  until reloaded (it does not write).

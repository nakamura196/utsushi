# Plan: a workflow each project defines, kept in the TEI

Status: design, 2026-12-05 (Stages 1–4 built). Extends `status-by.md` (who last changed a status) and `ocr-books.md` (book list for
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

(b) history, index version 2 with `stages`, the `credit` column, the history pop-up.

- Writing: `setStatusChangeText` (`lib/status-change.ts`) now only inserts (it no longer replaces); the place is as before.
  It checks that the earlier changes are all still there and the new one reads back first. `assertOnlyStatusEdit` is the
  stricter check used by `setFileBookStatus`: after removing the inserted line and normalising the `<revisionDesc` start tag the file
  must equal the old one. (A self-closing `<revisionDesc/>` also gains a closing tag; that case relies on the first check only.)
  The genetic `savePage` puts the new change before `GePage.statusChanges` when the page status differs from the opened file
  (`GePage.statusChange` is gone; the book view's `PageSummary` has both `statusChange` = latest and `statusChanges`).
- Reading: `readStatusChanges` (all, newest first), `readStatusChange` = the first. Files written by the replace version have one change
  and read the same.
- OCR editor: the in-memory override now holds all changes made in the session (`changes`, newest first) and writes them with
  the next text save (`withBookStatusChanges` in `lib/ocr-books.ts`; one already in the header is not added twice). It also survives
  the "commit to GitHub" save, so a later text save does not lose them. The history list is the session's changes plus the header's.
- Index: `stages` (`lib/status-change.ts`, `latestChangePerStatus`): a change without `@status` sets nothing; a book sent back
  and done again counts the latest "done". `version` 2 written, 1 read (entries without `stages` simply have none). A status change
  in the editor updates only that book's entry, so a version 1 index becomes version 2 with `stages` on touched books only; run
  `pnpm books-index` to fill the rest (the news item and docs say so). `--check` fails on a version 1 file.
- List: when a status has `credit`, a column named after its label ("corrector, 2026/12/18") and a filter by person (the people
  found in `stages[creditId].by`; the filter composes with the status filter and the search). A book with no `stages` entry shows "—".
  The CSV gets `credit_status` (the id), `credit_by`, `credit_at` after `editor_url` (only when a status has `credit`). The
  per-status by/at columns for every status, the local-time column and the last-commit column of the plan's (e) are not added.
- Pop-up: `components/books/StatusHistoryButton.tsx`, a small "History" button (closes on Escape or an outside click), next to the
  selector in the OCR editor (`BookStatusSelect`, from the opened file, no API call) and on the genetic page screen. Times in local time.
  The genetic book list and page cards keep showing the latest change only (no pop-up there).
- Not done: `add_header.py` of the first private data repository (see "To watch") is outside this repository and is not changed;
  it must keep `change[@type="status"]` before Stage 2 is used there. The smoke tests are extended
  (`e2e/ocr-books-status.signed-in.spec.ts`, `e2e/genetic.signed-in.spec.ts`: two successive changes leave two lines, the pop-up
  lists both) but were not run against real GitHub.

## Stage 3 as built (2026-12-06)

(d) the bookmark, in the browser only. No TEI, index or config change.

- `lib/bookmarks.ts` (pure apart from the storage lookup, tested): one `localStorage` entry `utsushi-bookmarks`, a map from
  `owner/repo@branch:path` to `{page, pageId?, line?, at}`; only the latest 500 books are kept. Every access is in try/catch and
  parsing is tolerant, so the editor works with storage blocked.
- Choice where the plan was silent: the plan says "canvas id"; the OCR editor's own address is the page number (`page=`), so the
  bookmark stores the page number and the page's id in the file (`TEIPage.id`). On reading, the id is tried first (pages added or removed
  in between), then the number; a bookmark that fits neither is not offered.
- Saving: the OCR editor (`src/pages/Editor.tsx`) writes it whenever the page or the selected line changes, for any GitHub file, not only
  books. While the offer is open nothing is written (the editor is on page 1 only because it just opened).
- Offer: on opening a GitHub file whose address has no `page`, a bar with a "Continue from page N (date)" button. It never moves by
  itself; moving to another page by hand, or "Not now", closes it. An address with `page` is never overridden and never offered.
  Page 1 is not offered (nothing to continue). Accepting also selects the stored line.
- Book list: the OCR list (`FileBookList`) shows "Continue (p. N)" next to a book with a bookmark on page 2 or later; it links to
  the editor with `page=N`. Not done: the genetic book list and genetic editor (the pages are separate files there; a bookmark per
  page file would need its own design).
- Docs: `content/docs/modes/ocr/01-using.{ja,en}.md` say it lives in this browser only; news item `bookmark`.

## Stage 4 as built (2026-12-06)

(c) the assignee. Off unless `"assignment": true` in `.tei-editor.json` (`parseModeConfig`; a non-boolean is a config error; `false` = absent).
With it off no screen shows anything of it. It reaches the screens from the same nearest-config lookup as the statuses
(`EditorBooks.assignment`, `FileBookList`'s `assignment`).

- TEI: `lib/assignment-change.ts` writes and reads `change[@type="assignment"]` exactly as in (c) above (`<name ref="https://github.com/x"/>`
  for an account, `<name>text</name>` for free text, no `name` = cleared). A `name/@ref` that is not a GitHub account is read as text.
  The index (`BooksIndexEntry.assignee`, a string: the login or the free text) is the latest change; the version stays 2 (additive), and
  `scripts/books-index.ts` fills it through `bookIndexEntry`, so a rebuild needs no change to the script.
- Not disturbing status changes: the insert and check logic of Stage 2 was made generic (`insertChangeText`, `assertOnlyInsertedChange`,
  `insertHeaderChange` in `lib/status-change.ts`); the status path behaves as before. Each reader looks only at its own `@type`, so
  "the latest status change" and "the current assignee" are independent. The assignment check is stricter than the status one: the
  `<revisionDesc` start tag must not change at all (`assertOnlyAssignmentEdit`).
- Writing: `setFileBookAssignments` (`lib/book-store.ts`) takes any number of book paths and writes all changed book files and the index in
  ONE commit through `commitFiles` (the Git data API path the status change already uses; it reads at the branch head and retries on a
  conflict). One book = the same function with one path. A book that already has that assignee is left out (no empty history line); if none
  changes, nothing is committed. If one book cannot be edited safely, nothing is committed. The index entry of a changed book is rebuilt
  from its file, as for status changes.
- OCR editor: `components/editor/BookAssigneeSelect.tsx` next to the status selector; applying commits at once and the editor keeps the
  change in memory for the next text save (`assignOverride`, `withBookAssignmentChanges`), like the status, so a text save does not lose it.
- List: `FileBookList` gets an Assignee column, a filter (all / unassigned / each person found in the index), tick boxes (shown to signed-in
  users with write access) and one "Assign N selected" bar. The CSV has `assignee` after the other columns when on.
- Choices (`lib/collaborators.ts`, `components/books/AssigneeChooser.tsx`): the repository's collaborators (`repos.listCollaborators`,
  paginated, cached per page load; any failure gives an empty list) plus "Other name…" free text; "Nobody" clears. Nothing is written until
  "Assign" is pressed (a select that commits on change would be dangerous for a bulk action). Free text is trimmed and its runs of
  whitespace collapsed. Choice where the plan was silent: the picker is not preselected to the current assignee when it is not a collaborator
  and not free text; it then shows the text field.
- Not done: the genetic layout has no assignee (the plan's (c) covers books with a book list; genetic status is per page). A "history" pop-up
  for assignments (status has one; not asked for). The collaborators call needs the token's `repo` scope, which sign-in already has.
- Docs: `content/docs/common/04-repository-config.{ja,en}.md`, `content/docs/modes/books/01-using.{ja,en}.md`; news item `assignee`.

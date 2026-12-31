# Using the book list and status

See the progress of each book in one list.
Mark books or pages Not started, In progress or Done (or the statuses your project defines), and see who changed the status and when.

## Where it is available

- It is always on in the genetic edition.
- In OCR proofreading, for a folder where one TEI file is one book, turn it on with `books` in the settings file. How to write it is in [Repository settings](/docs/repository-config).

## How to open it

Pick the repository on the GitHub page. When it says "This repository is organised by books.", press "Open the book view".

## In an OCR repository

- The list shows how many books are done and each book's status (Not set, Not started, In progress, Done).
- Filter by status, search by shelf number or title, and sort by number or by most recent status change.
- "Download CSV" saves the books on screen (with the filter and order you chose) as a file for a spreadsheet; see below.
- Choose a shelf number to open the book in the OCR proofreading editor; "Continue (p. N)" opens it at the page you stopped at. "Pages" next to the title opens the book's page list (next section).
- A book whose pages are all in the same state shows that status and one assignee. If its pages differ, the list shows how many pages are in each status ("2 done · 2 in progress") and the assignee column says "several".
- In the editor, "Book status" at the top is the status of the whole book. It is saved to GitHub at once, and every page takes it, also pages given their own status. When the pages differ it says "Differs by page".
- When you start a book, set it to "In progress", so that others do not work on it at the same time. To share a book between several people, set the pages in the page list.
- In the editor, the numbers of the books before and after stand on both sides of the file name at the top. Press one to open that book at its first page. With edits that are not saved you choose "Save and go", "Go without saving" or "Stay here"; going without saving is asked once more, because the edits are lost. Going to the book list or the top page asks the same. Which side is which follows "Page and book buttons" in the settings.
- Shift-click a second box to tick all the books between. You can also filter by number or status first, then tick the box in the heading for all the books shown.
- Tick books and press "Download XML" to save their TEI files exactly as they are on GitHub: one book as its own file, two or more in a ZIP. If any of them cannot be read, nothing is saved and you are told which.
- When the window is wide enough, the status and the assignee of the book are also at the top of the editor. To change them, open "Status" at the left edge.
- The "History" button next to the status lists every status change so far (status, who, when), newest first.

## In a genetic-edition repository

- Create books with "Add book" and add page images with "Add pages" (from a IIIF manifest, an image address, or an uploaded photo).
- Status is set per page.
- "Download CSV" saves one row per page (see below). It is available once the pages have been read; at most the first 200 pages are read.

## The page list (canvas list)

Press "Pages" in the OCR list, or open a book in the genetic edition (where the table is the first view of a book), and the page list opens: one row per page image (canvas), with its image, status, assignee and last change.

- Filter by status (the buttons) and by assignee. A click on a row, or on the page name, opens the editor at that page. "Continue from p. N" appears when this browser remembers a place.
- Tick rows to change several pages at once. Shift-click a second box to tick the whole range between them (rows hidden by a filter are not touched). In the bar above the table, choose an assignee and/or a status (leave "No change" for the one you do not want to touch) and press "Change N selected". All the pages go into one commit.
- Several people can work on different pages of the same book. Each change is its own commit read at the latest version, so two people changing different pages both succeed. Saving the text of the same book file at the same time is not merged: the second person has to reload and redo that edit (not tried on GitHub; from reading the code).
- "Download CSV" saves one row per page: `book`, `canvas`, `n`, `status`, `status_label`, `changed_by`, `changed_at`, `editor_url`, and `assignee` when switched on.
- A page that has no `xml:id` in the TEI cannot be changed one by one; its row says so. The whole book can still be assigned from the book list.
- For a genetic book, the "Table / Thumbnails" switch above the list changes the view; the thumbnails are the grid of pictures as before.

### How the per-page records are kept (OCR)

The TEI header's change history gets one record per change, as before. A record about some pages names them with `target`, the standard TEI attribute of `change`:

```xml
<change type="status" status="done" when="2026-12-09T05:12:00Z" who="https://github.com/editor1" target="#p0012 #p0013"/>
<change type="assignment" when="2026-12-09T05:20:00Z" who="https://github.com/lead" target="#p0012 #p0013"><name ref="https://github.com/editor1"/></change>
```

A record without `target` is about the whole book, so TEI files written before this stay valid as they are. The current value of a page is the latest record that names the page or the whole book; if none applies, the book's own `status` attribute is used. Per-page records do not change that attribute. The `target` is the page's `xml:id` (`surface/@xml:id`).

## Your own statuses

The names and order of the statuses can be set per repository (for example "Ready", "In progress", "Work done", "Checked").
The filter, counts and progress bar follow that order, and the last status counts as finished.
How to write it: [Repository settings](/docs/repository-config).

## Keeping who set "Done"

Each status change is added as one record; nothing is replaced.
If a corrector sets a book to "Work done" and a lead then sets it to "Checked", the corrector's "Work done" stays on record.

Give one status `credit: true` in the repository settings ([repository settings](/docs/repository-config)) and the book list gets a column named after that status.
It shows who last set that status and on what date (for example "corrector, 2026/12/18" in the "Work done" column), and you can filter the list by that person.
If a book is sent back and set to "Work done" again, the latest "Work done" counts.
Without `credit`, there is no such column.

## Assignee (when switched on)

If the repository settings have `"assignment": true` ([repository settings](/docs/repository-config)), books can be assigned to someone. Otherwise none of this appears.

- In the OCR editor, the "Assignee" button under "File" at the left edge sets the assignee of the whole book (one record without `target`). Choose "Nobody" to clear it. It says "several" when the pages differ.
- In the page list, tick pages and set the assignee (and/or the status) for all of them in one commit.
- In the book list, tick several books, pick the assignee and press "Assign N selected". This assigns the whole book, as one record without `target`; all the books and the index go into one commit.
- You choose from the repository's collaborators, or "Other name…" and type any name (for someone without a GitHub account). If the collaborator list cannot be read, typing a name still works.
- Each assignment is added as one record in the book file (who assigned it and when); nothing is replaced, and the latest one is the current assignee. Setting a status does not change the assignee, and assigning does not change the status.
- The list has an "Assignee" column and a filter by person (it also finds books where only some pages are assigned to that person). The CSV has an `assignee` column: the name, or `several` when the pages differ.

With one file per page (genetic books) the assignee belongs to each page and is written into that page's own file (not `book.json`):

- In the editor, the "Assignee" button in the header sets the assignee of the page you have open. It is saved at once, as its own commit, and does not disturb unsaved edits.
- On the book screen, tick pages and press "Assign N selected"; all the page files go into one commit.
- The book list shows the one name when every page of a book has the same assignee, and "several" when they differ. The CSV has one row per page, with an `assignee` column.

Credit for a book still comes from who set the "credit" status. The assignee is the plan; the history of status changes is what happened.

## Download CSV

The "Download CSV" button on the list saves what you see as a file that Excel and other spreadsheets open (UTF-8, comma separated).
It uses only what the list already has, so nothing more is read from GitHub.

- OCR repository: one row per book, in the order on screen after your filter and sort. For a book whose pages differ in status, `status` is `mixed` and `status_label` lists the counts. Columns: `id`, `file`, `title`, `pages`, `status` (the id written in the file), `status_label`, `status_changed_by`, `status_changed_at` (UTC, ISO 8601), `editor_url` (link to the book in Utsushi, including the branch). When a status has `credit`, `credit_status` (its `id`), `credit_by` and `credit_at` follow.
- Genetic edition: one row per page. Columns: `book`, `page_file`, `status`, `status_label`, `status_changed_by`, `status_changed_at`, `editor_url`.
- The file name is `<repository>-books-YYYYMMDD.csv`. The column names are always in English, whatever language the screen uses; `status_label` is in the language of the screen.
- A book with no status has empty status columns. A status that is not in the list shows its id and an empty label.

## Status last changed

"Status last changed" shows who (GitHub account) last changed the status, and when.
Changes are recorded from 4 December 2026; older ones show "—".
From 5 December, changes pile up as a history. The list shows the latest one; all of them are under "History" on the book screen.
To use the history in the list, build the index again (`pnpm books-index`).

Next: [the data format](/docs/modes/books/data-format).

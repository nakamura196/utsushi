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
- Choose a book to open it in the OCR proofreading editor. Choosing a value in "Book status" at the top saves it to GitHub at once.
- When you start a book, set it to "In progress", so that others do not work on it at the same time.
- The "History" button next to the status lists every status change so far (status, who, when), newest first.

## In a genetic-edition repository

- Create books with "Add book" and add page images with "Add pages" (from a IIIF manifest, an image address, or an uploaded photo).
- Status is set per page.
- "Download CSV" saves one row per page (see below). It is available once the pages have been read; at most the first 200 pages are read.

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

- On the book screen, pick the assignee next to the status and press "Assign". Choose "Nobody" to clear it.
- In the book list, tick several books, pick the assignee and press "Assign N selected". All the books and the index go into one commit.
- You choose from the repository's collaborators, or "Other name…" and type any name (for someone without a GitHub account). If the collaborator list cannot be read, typing a name still works.
- Each assignment is added as one record in the book file (who assigned it and when); nothing is replaced, and the latest one is the current assignee. Setting a status does not change the assignee, and assigning does not change the status.
- The list has an "Assignee" column and a filter by person. The CSV has an `assignee` column.

Credit for a book still comes from who set the "credit" status. The assignee is the plan; the history of status changes is what happened.

## Download CSV

The "Download CSV" button on the list saves what you see as a file that Excel and other spreadsheets open (UTF-8, comma separated).
It uses only what the list already has, so nothing more is read from GitHub.

- OCR repository: one row per book, in the order on screen after your filter and sort. Columns: `id`, `file`, `title`, `pages`, `status` (the id written in the file), `status_label`, `status_changed_by`, `status_changed_at` (UTC, ISO 8601), `editor_url` (link to the book in Utsushi, including the branch). When a status has `credit`, `credit_status` (its `id`), `credit_by` and `credit_at` follow.
- Genetic edition: one row per page. Columns: `book`, `page_file`, `status`, `status_label`, `status_changed_by`, `status_changed_at`, `editor_url`.
- The file name is `<repository>-books-YYYYMMDD.csv`. The column names are always in English, whatever language the screen uses; `status_label` is in the language of the screen.
- A book with no status has empty status columns. A status that is not in the list shows its id and an empty label.

## Status last changed

"Status last changed" shows who (GitHub account) last changed the status, and when.
Changes are recorded from 4 December 2026; older ones show "—".
From 5 December, changes pile up as a history. The list shows the latest one; all of them are under "History" on the book screen.
To use the history in the list, build the index again (`pnpm books-index`).

Next: [the data format](/docs/modes/books/data-format).

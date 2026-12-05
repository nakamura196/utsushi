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

## In a genetic-edition repository

- Create books with "Add book" and add page images with "Add pages" (from a IIIF manifest, an image address, or an uploaded photo).
- Status is set per page.
- "Download CSV" saves one row per page (see below). It is available once the pages have been read; at most the first 200 pages are read.

## Your own statuses

The names and order of the statuses can be set per repository (for example "Ready", "In progress", "Work done", "Checked").
The filter, counts and progress bar follow that order, and the last status counts as finished.
How to write it: [Repository settings](/docs/repository-config).

## Download CSV

The "Download CSV" button on the list saves what you see as a file that Excel and other spreadsheets open (UTF-8, comma separated).
It uses only what the list already has, so nothing more is read from GitHub.

- OCR repository: one row per book, in the order on screen after your filter and sort. Columns: `id`, `file`, `title`, `pages`, `status` (the id written in the file), `status_label`, `status_changed_by`, `status_changed_at` (UTC, ISO 8601), then `<id>_by` and `<id>_at` for each status of the list (who set that status last, and when; `id` is the status id from the settings file, for example `done_by`, `done_at`), and `editor_url` (link to the book in Utsushi, including the branch).
- Genetic edition: one row per page. Columns: `book`, `page_file`, `status`, `status_label`, `status_changed_by`, `status_changed_at`, `editor_url`.
- The file name is `<repository>-books-YYYYMMDD.csv`. The column names are always in English, whatever language the screen uses; `status_label` is in the language of the screen.
- A book with no status has empty status columns. A status that is not in the list shows its id and an empty label.

## Status last changed

"Status last changed" shows who (GitHub account) last changed the status, and when.
Changes are recorded from 4 December 2026; older ones show "—".

## History and credit

Every change of the status is kept (from the version of 5 December 2026), not only the last one.
Next to the status selector, the history button (a clock icon with the number of records) opens a list of all changes: the status, who set it, and when, newest first.

If your settings file marks one status with `"credit": true` (see [Repository settings](/docs/repository-config)), the OCR book list gets one more column named after that status, showing who set it last and when.
Use it to see who did the work even after someone else has checked the book. A drop-down above the table filters the books by that person.
Books whose history has not been read into the index yet show "—" there; build the index again to fill it.

Next: [the data format](/docs/modes/books/data-format).

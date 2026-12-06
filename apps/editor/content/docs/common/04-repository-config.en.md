# Repository settings

Which screen opens a file is decided by the settings file `.tei-editor.json`.
It can sit at the root of the repository or in any folder inside it.

## How the screen is chosen

- Starting from the folder of the file you open, Utsushi looks up through the parent folders to the root of the repository, and uses the first settings file it finds.
- If there is none, the file opens in the OCR proofreading screen. Existing repositories keep working without any change.
- With a settings file, the screen named by its `mode` opens.

So one repository can use a different screen in each folder, for example:

```
ocr/                         no settings file → OCR proofreading
books/.tei-editor.json       OCR proofreading with a book list
genetic/.tei-editor.json     genetic edition
```

With one settings file at the root only, the whole repository uses one screen, as before.

## Format

```json
{ "mode": "genetic", "profile": "ge-v1" }
```

| Key | Meaning |
| --- | --- |
| `mode` | The kind of screen: `ocr` (OCR proofreading) or `genetic` (genetic edition) |
| `profile` | The TEI profile the genetic edition uses. Currently `ge-v1` |
| `books` | Settings for the book list (next section) |
| `statuses` | The names and order of the statuses (see "Your own statuses" below) |

## Book list settings

In an OCR repository where one TEI file is one book, add `books` to get the book list and status.

```json
{ "mode": "ocr", "books": { "layout": "file-per-book", "dir": "docs" } }
```

- `layout` is `file-per-book` (one file per book).
- `dir` is the folder that holds the book files. Folders below it are not counted.
- `index` changes the name of the index file for the list. Without it, the name is `books-index.json`.
- `dir` and `index` are relative to the folder that holds the settings file.

In a genetic edition, the book list works without any setting: each folder under the settings file's folder is a book.
See [Book list and status](/docs/modes/books) for details.

## Your own statuses

By default a book (or a page, in the genetic edition) can be Not started, In progress or Done.
If your work has other stages, list them in `statuses`, in the order the work goes.
Here is an example with four stages: the XML is prepared, a corrector works on it, the corrector finishes, and the project lead checks.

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

- `id` is what is written in the TEI file (`revisionDesc/@status`). Use lowercase letters, digits and hyphens, starting with a letter (`checked`, `in-progress`). No two statuses can have the same `id`. Keep an `id` once files use it; change the `label` when you only want another name.
- `label` is what people see. Write one text, or `{ "ja": "…", "en": "…" }` for each language. If one language is missing, the other is shown.
- The order is the order of the stages. The selector, the counts and the progress bar follow it, and the last status counts as finished in the percentage.
- `credit: true` marks the status whose setter is the worker (at most one status). The book list gets a column named after that status (who last set it, and the date) and a filter by that person, and the CSV gets `credit_*` columns. Build the index again with `pnpm books-index`.
- Without `statuses`, the three default statuses are used, so existing repositories need no change. A book with no status is still "Not set", outside the list.
- A status written in a file that is not in the list (a renamed id, a typo) is shown as it is with "unknown status", counted apart, and left untouched unless someone chooses another status.
- Like the screen mode, the list comes from the nearest settings file. A settings file in a folder without `statuses` uses the default three; it does not borrow the list from a folder above.

## Assigning books (optional)

Add `"assignment": true` to the settings file to let a project hand out books.
It is off by default: without it, nothing about assignees appears on any screen.

```json
{ "mode": "ocr", "books": { "layout": "file-per-book", "dir": "docs" }, "assignment": true }
```

With it on, the book list gets an "Assignee" column, a filter, and tick boxes to assign several books at once; the page list of a book gets an "Assignee" column and a bulk change; the editor header gets an "Assignee" control for the page you have open; and the CSV gets an `assignee` column.
In the OCR layout the assignee of a single page is a `change` record with a `target` (the page's `xml:id`); the book list shows the one name, or "several" when the pages differ.
With one file per page (genetic books) the assignee is per page: the editor and the book screen get the control, the book list shows the one name or "several", and the CSV gets the column per page.
The assignee is kept in the TEI as a history, like the status. See [Using the book list](/docs/modes/books/using).

## Mistakes in the settings

If the settings file cannot be read as JSON, names an unknown `mode`, or has a `statuses` list that breaks the rules above (an id used twice, no label, more than one `credit`), an error screen is shown and no editor opens.
A settings file further up is not used instead.
Fix the file and open it again.

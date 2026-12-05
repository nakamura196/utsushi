# Data format for the book list

The book list reads one of two kinds of files, depending on how the repository is organised.
In both, the status values are `todo` (not started), `in-progress` and `done`.

## One TEI file per book (OCR proofreading)

Write `books` in the settings file.

```json
{ "mode": "ocr", "books": { "layout": "file-per-book", "dir": "docs", "index": "books-index.json" } }
```

- Each TEI file in `dir` is one book. Folders below it are not counted.
- `dir` and `index` are relative to the folder that holds the settings file.
- The name of a book is its file name without `.xml` (for `docs/001-01.xml`, `001-01`).
- **The status is kept in the book file, in `revisionDesc/@status`.**

```xml
<revisionDesc status="in-progress">
  <change type="status" status="in-progress" when="2026-12-18T07:31:12Z" who="https://github.com/example-user"/>
  <change type="status" status="todo" when="2026-12-03T05:12:00Z" who="https://github.com/example-user"/>
</revisionDesc>
```

`change[@type="status"]` records who changed the status, and when. Each change adds one line at the top and keeps the earlier ones (a history).
The first record is the latest change. Clearing the status adds a record without `status`.
Changing a status changes only the `revisionDesc` start tag and that one line in the file.

### The index file

The list is drawn from an index file (by default `books-index.json`) instead of opening every book file.
The index is a copy made from the book files.

```json
{
  "version": 2,
  "books": {
    "001-01": {
      "file": "docs/001-01.xml",
      "title": "…",
      "manifest": "https://example.org/iiif/001-01/manifest",
      "pages": 111,
      "status": "done",
      "updated": "2026-12-01T00:00:00Z",
      "statusBy": "lead",
      "statusAt": "2026-12-20T02:10:00Z",
      "stages": { "done": { "by": "corrector", "at": "2026-12-18T07:31:12Z" } }
    }
  }
}
```

- `stages` holds, for each status, who (`by`) and when (`at`) made the latest change that set it. It is built from the history. `version` is 2 (1 is still read).
- Build the index locally with `pnpm books-index <checkout of the repository>`. With `--check`, it only reports whether the index is up to date.
  When the settings file is in a folder, add `--folder <folder>` (for example `--folder books`).
- When you change a status in Utsushi, the book file and its index entry are updated in one commit.
- When files are changed outside Utsushi (bulk OCR and so on), build the index again and commit it.

## One TEI file per page (genetic edition)

Each book is a folder with `book.json` and the page files. No index is needed.
The status of a page is `revisionDesc/@status` in the page file.
The format is in [TEI format for the genetic edition](/docs/modes/genetic/data-format).

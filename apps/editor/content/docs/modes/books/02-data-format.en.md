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
<revisionDesc status="checked">
  <listChange>
    <change type="status" status="checked" when="2026-12-20T02:10:00Z" who="https://github.com/example-lead"/>
    <change type="status" status="done" when="2026-12-18T07:31:12Z" who="https://github.com/example-user"/>
    <change type="status" status="in-progress" when="2026-12-10T01:02:03Z" who="https://github.com/example-user"/>
  </listChange>
</revisionDesc>
```

Every change of the status adds one `change[@type="status"]`, newest first: who changed it, to what, and when.
Earlier records are never removed or rewritten, so the history stays in the file, and "who set it to Done" is still known after someone else changes the status.
The first record is the latest change. A cleared status is a record without `status`.
A change adds one line (inside `listChange` when the file has one, otherwise first inside `revisionDesc`); nothing else in the file changes except the `status` attribute on the `revisionDesc` tag.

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
      "statusBy": "example-user",
      "statusAt": "2026-12-18T07:31:12Z",
      "stages": { "done": { "by": "example-user", "at": "2026-12-18T07:31:12Z" } }
    }
  }
}
```

- Build the index locally with `pnpm books-index <checkout of the repository>`. With `--check`, it only reports whether the index is up to date.
  When the settings file is in a folder, add `--folder <folder>` (for example `--folder books`).
- `statusBy` and `statusAt` are the latest change. `stages` holds, for each status, the latest change that set it (a book sent back and set to Done again counts the latest one). It is what the credit column and the CSV use. Version 1 indexes (without `stages`) are still read; build the index again with the current script to fill `stages` from the files' history.
- When you change a status in Utsushi, the book file and its index entry are updated in one commit.
- When files are changed outside Utsushi (bulk OCR and so on), build the index again and commit it.

## One TEI file per page (genetic edition)

Each book is a folder with `book.json` and the page files. No index is needed.
The status of a page is `revisionDesc/@status` in the page file.
The format is in [TEI format for the genetic edition](/docs/modes/genetic/data-format).

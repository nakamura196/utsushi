# Repository settings

Which screen opens a file is decided by the settings file `.tei-editor.json` at the root of the repository.

## How the screen is chosen

- A repository without the settings file opens in the OCR proofreading screen. Existing repositories keep working without any change.
- With the settings file, the screen named by `mode` opens.

## Format

```json
{ "mode": "genetic", "profile": "ge-v1" }
```

| Key | Meaning |
| --- | --- |
| `mode` | The kind of screen: `ocr` (OCR proofreading) or `genetic` (genetic edition) |
| `profile` | The TEI profile the genetic edition uses. Currently `ge-v1` |
| `books` | Settings for the book list (next section) |

## Book list settings

In an OCR repository where one TEI file is one book, add `books` to get the book list and status.

```json
{ "mode": "ocr", "books": { "layout": "file-per-book", "dir": "docs" } }
```

- `layout` is `file-per-book` (one file per book).
- `dir` is the folder that holds the book files. Folders below it are not counted.
- `index` changes the name of the index file for the list. Without it, the name is `books-index.json`.

In a genetic-edition repository, the book list works without any setting.
See [Book list and status](/docs/modes/books) for details.

## Mistakes in the settings

If the settings file cannot be read as JSON, or names an unknown `mode`, an error screen is shown and no editor opens.
Fix the file and open it again.

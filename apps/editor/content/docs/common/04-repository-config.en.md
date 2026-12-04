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

## Mistakes in the settings

If the settings file cannot be read as JSON, or names an unknown `mode`, an error screen is shown and no editor opens.
A settings file further up is not used instead.
Fix the file and open it again.

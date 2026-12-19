# Getting started

Utsushi is an editor for transcribing and proofreading TEI/XML against page images.
This page describes the first steps.

## First steps

1. **Sign in or load.** Sign in with GitHub to open and save files in your repositories. Without signing in, you can load a TEI/XML file from your computer with "Load XML", or drop it on the editor.
2. **Open a file.** Choosing a file on the GitHub page opens the editor that matches the settings file (`.tei-editor.json`). Without that file, it is the OCR proofreading editor.
3. **Move between pages.** Use the page controls to move to another page. The current page number is shown in the header.
4. **Save.** Save to GitHub, or download the XML.

## Editing modes

The mode is set by the settings file `.tei-editor.json`, at the root of the repository or in a folder.
These modes exist now. How to use each one, and the TEI it reads and writes, are under "Modes" in the menu on the left.

- [OCR proofreading](/docs/modes/ocr)
- [Genetic edition](/docs/modes/genetic)
- [Book list and status](/docs/modes/books)

How to write the settings file is in [Repository settings](/docs/repository-config).

## Tips

- Save often, at natural break points.
- When saving to GitHub, write a message that says what you changed.
- Display preferences (layout, text size) are kept in your browser. In another browser or at another address, set them again.

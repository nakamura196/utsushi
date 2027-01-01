# Using OCR proofreading

Proofread OCR output line by line against the page image.
Regions on the image correspond to transcribed lines, and you can re-run OCR in the browser.

No setting is needed. Repositories without the settings file, and local files, open in this screen.

## How to proofread

1. Open a TEI file from the GitHub file list. Open a local file with "File" at the left edge, or drop it on the page.
2. Compare the list of lines on the left with the image on the right. Double-click a line to correct its text (Enter to confirm, Esc to cancel).
3. Press "Add region" and click two opposite corners on the image. A new region and an empty line are inserted right after the selected line.
4. Run OCR on a single region or on the whole page. When done, press "Save" at the left edge. For classical Chinese books you can also use [TongGuOCR](/docs/modes/ocr/tonggu-ocr).

## The screen

The icons at the left edge choose what is shown beside the image. The image stays in view.

- **Save**: always at hand. While there are edits you have not saved it is colored and says "Unsaved" with the number of edits; the color gets stronger as they add up.
- **Text**: the list of lines. Double-click the small text under a line to change its type, subtype or zone.
- **OCR**: "This page" reads the page you have open; "Many pages" reads several, one after another. Choose the OCR engine here; OCR of a single line uses the same one.
- **Status**: change the status and the assignee of the book.
- **File**: open another document, download the XML, save to another place on GitHub, or replace the XML of this book.
- **Settings**: text size, line spacing, layout, direction of the page and book buttons, the left menu, colors and language.

Drag the border between the text and the image to change the widths; double-click it for the usual ones. Double-click the page number to type a page to go to.

## Re-read several pages

Read pages of one file again, one after another, with the OCR engine you choose, and replace their present regions and lines.

1. Press "OCR" at the left edge and choose "Many pages". The image stays in view, and you can go back to "Text" and work while it reads.
2. Choose the engine and enter the pages, for example "1-10, 15". You can also pick only the pages that contain a given text.
3. Press "Read". If you stop half-way, the pages already read can still be used, and "Go on" reads the rest. The readings stay in this browser: if the page closes half-way, open the same book again and go on (for the latest three books; not for pages whose text has been changed and saved since).
4. Press a page in the list: its image is shown, with the present text and the new reading side by side. Long lines that would be lost have a red frame on the image too. Tick the pages to replace and press "Replace". The text does not change before that.
5. Save. One "Undo" takes the whole replacement back.

- Every page you ask for is read. Pages with a status, and pages whose lines have a type (such as a gloss headword), are taken as worked on and left out of the replacement; tick them in the list to replace them too. Types are carried over to the lines at the same place.
- A page is left out of the replacement at first if a long line of its present text (8 characters or more) is not in the reading. Compare it with the image and tick the page to replace it anyway. Missing lines shorter than that are not detected here.
- Two other kinds of page are left out at first: those where many lines came without a position, so that replacing them would remove the present regions, and those without text in a book that otherwise has it (endpapers and the like).
- At first every line of a page is replaced. To keep a line of the present text, choose its left side in the comparison: its text and its region stay as they are. "Use all" in the heading chooses one side for every line. The same works when you read a single page as a whole.
- If the lines are in a different order, the same line can appear in two separate rows. Keep it in only one of them, or it will be there twice.
- To read only a part again, draw a range and run OCR on it.
- Keep the tab open while it reads.

## Continue where you stopped

When you move between pages, the editor remembers the page (and the selected line) in this browser.
Open the same book later without a page in the link, and a button offers "Continue from page N". It never jumps by itself, and a link that names a page is always followed as written.
In the book list, a "Continue" link appears next to books you have worked on.

The genetic edition (one file per page) has it too: the bookmark is kept per book and names the page, the book screen offers "Continue from page N" (it never jumps by itself), and the book list shows a "Continue" link.

The bookmark lives in this browser only. It is not saved to GitHub, so other people do not see it and it does not follow you to another computer or browser. Clearing the site data forgets it. The latest 500 books are kept.

## Lines

Add lines with "Insert line", between lines or after the last one. Drag to reorder. Press the expand icon to edit a line's attributes.

## Regions

"Add region" draws a rectangle on the image and creates its line. Regions without a transcription are shown in red on the image.

## Line attributes

Expand a line to edit its type, subtype, linked region and more.

## Keyboard shortcuts

- Ctrl/⌘ + Z: undo (Ctrl/⌘ + Shift + Z to redo)
- Esc: cancel editing a line's text
- Delete: delete the region selected on the image

Next: [the TEI this mode reads and writes](/docs/modes/ocr/data-format).

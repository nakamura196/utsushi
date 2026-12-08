# Using the genetic edition

Transcribe manuscript pages by writing stage (layer).
Draw regions and lines on the image and add text, tags and notes. Each page is one file, grouped in a folder per book.

This screen opens for a repository (or folder) whose settings file says `"mode": "genetic"`.
How to write it is in [Repository settings](/docs/repository-config).

## How to edit

1. Sign in with GitHub, pick the repository and press "Open the book view". Choose a book to see its pages, and a page to open the editor.
2. Use "Add a layer" to create one layer per writing stage (first draft, later additions, and so on).
3. With the drawing tools (Rectangle, Polygon, Line, Baseline), draw regions on the selected layer and enter text, tags and notes.
4. "Typeset" (T key) shows the transcription as type. Ctrl+Z / ⌘Z undoes.
5. Choose the "Page status" and press "Save" (Ctrl+S / ⌘S) to save to GitHub. If the page changed on GitHub after you opened it, nothing is overwritten and you are told.

## Moving the image, and the height of the side boxes

Moving the image works as in common drawing apps.

- Choose the "Move" tool (H key) and drag. With another tool selected, hold Space and drag.
- While drawing a rectangle or a baseline, bring the pointer to the edge of the image area and the image scrolls that way.
- On an iPad or other tablet, two fingers zoom and move the image. Once you have drawn with a pen (such as Apple Pencil), the pen draws and a finger moves the image.

Drag the bar between the "Layers", "Signs in (layer)" and "Sign N" boxes on the right up or down to change their height.
The heights are remembered in this browser. Double-click a bar to go back to the default height.

## Continue and assignee

Opening a book offers "Continue from page N", and the book list has a "Continue" link (remembered in this browser only). With `"assignment": true` in the settings file, each page can be assigned to someone from the editor header or, for several pages at once, on the book screen. See [Book list and status](/docs/modes/books).

## Adding books and pages

In the book list, "Add book" creates a book and "Add pages" adds page images.
Add an image from a IIIF manifest, by pasting an image address, or by uploading a photo.
How to use the book list is in [Book list and status](/docs/modes/books).

## Pages that cannot be saved

A page that Utsushi reads, but cannot write back as the same content, opens read-only.
For example, a page with an element or a comment that Utsushi does not expect.
This keeps a save from silently dropping content.

Next: [the TEI this mode reads and writes](/docs/modes/genetic/data-format).

# The new screen (December 2026)

The OCR correction screen changed on 19 December 2026. This page shows where each button went and what is new.
The data format has not changed. Your existing files open as before.

There is also a video (4 minutes, Japanese voice and captions). Waiting for OCR is shown sped up.

![The new screen, and reading several pages again (4 minutes, in Japanese)](https://youtu.be/SpBoGT0EmfE)

## What changed

- The buttons at the top of the screen are now in a column at the left edge.
- Several pages can be read again with OCR in one go.
- OCR of a whole page now replaces the lines of that page instead of adding new lines after them.

![The new screen. The column at the left edge switches what is shown beside the image](/guide/new-screen/file.webp)

An icon at the left edge switches only the part beside the image. The image stays. Press "Text" to return to the lines.
The pictures on this page show the Japanese screen.

## Where the buttons went

| To do this | Before | Now |
| --- | --- | --- |
| Save | Top right | "Save" at the left edge |
| Return to the book list | Top | "Book list" at the left edge |
| Change the book's status or assignee | Top | "Status" at the left edge |
| Open another XML file | "More" menu | "File" at the left edge, or drop the file on the screen |
| Save under another name, download the XML | "More" menu | "File" at the left edge |
| OCR of a page or a range | Button above the text | "OCR" at the left edge |
| Choose the OCR engine | Button above the text | Inside "OCR" at the left edge |
| Text size, line spacing | Buttons above the text | "Settings" at the left edge |
| Layout, colours, language, help | "More" menu | "Settings" at the left edge |
| Sign in, sign out | Top right | Bottom of the column at the left edge |

Undo, redo, "Add region" and the OCR button of each line are where they were. "Add to End" is gone: use "Insert line" under the last line, which can be pressed again and again.

## Unsaved work

While there are unsaved edits, "Save" at the left edge shows "Unsaved".
Leaving the page in that state asks you to confirm.

## OCR of a whole page

Reading a page that already had lines used to keep them and add the new lines after them.
The result now replaces them. The present text and the result are shown side by side first, so you can compare before deciding.

![The panel for OCR of a whole page](/guide/new-screen/page-ocr.webp)

Pages whose lines were doubled by an earlier OCR are not repaired automatically. Delete the extra lines, or read the whole page again and replace them.

## Read several pages again

1. Press "OCR" at the left edge, choose "Many pages", and choose the OCR engine.
2. Enter the pages, for example "1-10, 15". You can also enter some text, such as 音釋, and select only the pages that contain it.
3. Start reading. You can return to the text and work while it reads. Keep this tab open.
4. Press a page to compare the present text with the result.
5. Tick the pages to replace and press the replace button. The text does not change before that.
6. Save.

![Selecting only the pages that contain 音釋](/guide/new-screen/book-pages.webp)

OCR sometimes skips lines. A page where a long line of the present text is missing from the result is left out at first. So are pages that would lose their regions, and pages without text, such as endpapers.

![After reading. Pages 46 and 48 are left out](/guide/new-screen/book-results.webp)

Press such a page to see the lines that would be lost, in red both in the text and on the image.

![Three lines that would be lost, in red](/guide/new-screen/book-compare.webp)

### Before you use it

- Replacing covers every line of a page. Reading a page again for its glosses also changes the main text on that page, and character forms may change.
- Every page you ask for is read. Pages with a status, and pages whose lines have a type, are left out of the replacement at first; tick them to replace them too.
- Missing short lines are not detected. Please compare with the image.
- Until you save, one "Undo" takes back the whole replacement.

See also [Using the OCR correction screen](/docs/modes/ocr/using) and [Read with TongGuOCR](/docs/modes/ocr/tonggu-ocr).

## Source of the images

The images on this page are from the project on the Jiaxing Canon held by Yūrensha (酉蓮社蔵嘉興版大藏經プロジェクト).

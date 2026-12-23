# Reading with TongGuOCR

TongGuOCR is an OCR engine for classical Chinese books and manuscripts. Use it on one region, on a range you select, or on a whole page.
It runs on your own computer, in an app called [Local OCR](https://lo.ldas.jp). The image is not sent to any other OCR service.

The video and the screenshots show the Japanese screens. The buttons are in the same places in English.

![The whole procedure (62 seconds, no sound, Japanese captions)](/guide/tonggu-ocr/demo.ja.mp4)

## Before you start

1. Update [Local OCR](https://lo.ldas.jp) to 0.1.14 or later.
2. Download TongGuOCR in the settings of Local OCR. With PaddleOCR-VL downloaded too, more lines get a region on pages with interlinear notes.
3. In the settings of Local OCR, turn on "Let other tools use this". Add `https://utsushi.ldas.jp` to "Pages allowed to connect" if it is not there.

## Try it on the sample

[Open the sample](/en/editor?sample=tonggu) and follow the steps below. You do not need to sign in, and nothing on GitHub changes.

## Choose the engine

Press "OCR" at the left edge and choose "TongGuOCR" under "OCR engine". The editor remembers your choice.

![Choosing TongGuOCR in the list of engines](/guide/tonggu-ocr/engine.webp)

## Read one region

Go back to "Text" at the left edge and press the OCR button on the right of the line.
The first time, the browser may ask for permission to access other apps and services on this device. Allow it.

![The OCR button of a line](/guide/tonggu-ocr/region-button.webp)

The text goes into that line.

![The region read as 顰蹙](/guide/tonggu-ocr/region-result.webp)

## Read a range

1. Press "Add region" and click two opposite corners on the image, around everything you want to read. Then stop drawing with the same button.
2. With that region still selected, press "OCR" at the left edge.
3. Check that only the selected region will be read, and run OCR.
4. Check the lines, then add them as regions.

![A region drawn around the range](/guide/tonggu-ocr/range-drawn.webp)

![Running OCR on the selected region only](/guide/tonggu-ocr/range-dialog.webp)

![The five lines that were read](/guide/tonggu-ocr/range-result.webp)

The region you drew is replaced by one region per line.

![One region per line](/guide/tonggu-ocr/range-applied.webp)

## Read a whole page

Press "OCR" at the left edge and run it on the whole page. The present text and the reading are shown side by side, to compare with the image before you decide. If the page already has regions or lines, the reading replaces them ("Undo" brings them back). Page 2 of the sample is ready for this.

TongGuOCR sometimes skips lines. Lines that may have been skipped are listed before you add the result.

![The list of lines that may have been skipped](/guide/tonggu-ocr/page-notes.webp)

Compare the result with the image and correct it. Lines that could not be placed are marked as having no zone.

![The lines of the whole page](/guide/tonggu-ocr/page-applied.webp)

## Single glosses and spaces

Under the engine on the OCR screen there are two settings. Both look at the empty parts of the image; the characters that were read are not changed. They do not apply to the OCR button of a single line.

- **Put single-character glosses on lines of their own** (on at first): a small 二, 引 or 上 on the right side of a column gets its own line and region instead of being mixed into the main text. Only numbers and a fixed set of characters such as 引, 上, 去, 合 and 切 are cut out.
- **Spaces inside a line**: what to do with gaps of about one character, such as those between verses. You can ignore them (the setting at first), insert a full-width space, or start a new line and region after the space.

A change applies to the pages you read from then on. Stains and show-through can hide a gloss or add a space, so compare the result with the image.

## What finds the lines

The text is always read by TongGuOCR in Local OCR. What finds the position of each line (its region) depends on what you read.

| What you read | What finds the lines |
| --- | --- |
| One region | Nothing. The region is used as it is |
| A range | PaddleOCR-VL in Local OCR. If it cannot be used, NDL Koten OCR in the browser |
| A whole page, with the line finder | The line finder for TongGuOCR in Local OCR |
| A whole page, without it | The same as for a range |

The line finder needs Local OCR 0.1.16 or later. In the settings of Local OCR, set TongGuOCR to "With line positions" to download it (123 MB). There is nothing to set in Utsushi.

When PaddleOCR-VL or NDL Koten OCR finds the lines, Utsushi pairs them with the lines of TongGuOCR by how similar the text is. A line with no similar counterpart has no zone.
With the line finder, the list of lines that may have been skipped is not shown.

## If it does not work

- **The browser is asking for permission**: allow it in the prompt at the top left of the window, then run OCR again.
- **Local OCR cannot be reached**: check that Local OCR is open, that "Let other tools use this" is on, and that `https://utsushi.ldas.jp` is among the pages allowed to connect.
- **Some lines are missing**: draw a region around them and read only that region.

## Source of the images

The images on this page and in the sample are from the Yūren-ja Jiaxing Canon Project (酉蓮社蔵嘉興版大藏經プロジェクト).

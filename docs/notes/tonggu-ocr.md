# TongGuOCR in the editor

## 2026-12-18: how to call it, measured on proofread pages

Asked for by a user: use TongGuOCR (added to Local OCR in 0.1.14) from the editor.

**Data.** Three openings of the Yurensha canon whose books are marked "checked": 001-01 p. 10 and 177-03 p. 10
(body text, 20 lines each) and 001-01 p. 26 (onshaku with interlinear notes, 87 lines). CER = edit distance over
characters against the TEI. No normalisation, so variant pairs (説/說, 已/巳, 在/𡉈) count as errors.
One Mac, Local OCR's own gateway. Three pages only: enough to choose a design, not to rank engines.

**Whole page at once.** 20 of 20 lines in the right order on both body pages, CER 5.5 % and 4.5 %, 7–8 s.
On p. 26 CER 19.9 %: it skipped about eleven consecutive lines (輔頰 … 撓) without any sign. No positions are returned.

**Crop by crop, p. 26.** CER 52 % for the plain crop, against 8.7 % for PaddleOCR-VL. Two things fix it:
a paper-coloured margin as wide as the crop's short side, and scaling large glyphs down.

| pixels, margin included | 001-01 p. 10 | 001-01 p. 26 | 177-03 p. 10 |
|---|---|---|---|
| 120k (chosen) | 6.0 % | 6.3 % | 4.8 % |
| 250k | 6.0 % | 10.1 % | 4.5 % |
| 500k | 5.8 % | 33.1 % | 9.6 % |

**Drawn ranges** (20 ranges of 2–26 lines). Margin and 500k pixels: 19 at 10 % or less, one at 28 %. Without the margin
small ranges reached 167 %; at 250k two full openings broke down (54 % and 528 %, a loop).

**Positions.** Match each line to the most similar line (similarity ≥ 0.5) of a positioned reading of the same image:

| boxes from | p. 10 | p. 26 | 177-03 p. 10 |
|---|---|---|---|
| NDL Koten OCR | 20/20 | 33/76 | 20/20 |
| PaddleOCR-VL | 20/20 | 67/76 | 20/20 |

Every matched box lay on a TEI zone with the same text (IoU > 0.4). The lines of the positioned reading that match
nothing are what was skipped, plus the holder's label and the fore-edge title; the dialog lists them.

**Rejected.**
- Detecting lines first and sending each to TongGuOCR: loses the page context that makes it good, and depends on the
  line detection, which is weak on interlinear notes.
- Adding the text without positions: reading a range would have replaced existing regions with lines that have none.

**Found on the way.** Local OCR 0.1.14 turns `<right|down>` into a line break but leaves one-part marks such as `<left>`
in the text (`顰<left>毗`). The editor strips both. Its default allowed origins do not include https://utsushi.ldas.jp.

**Not checked.** Manuscripts, other holders' images, Windows, time with both models on a small-memory machine.

## 2026-12-18 (later): re-reading many pages at once

Asked for by the same user, who wants to re-read whole books that nobody has proofread. The dialog works with every
engine, so a new engine needs no new work here.

**Tried on** a machine-read book of 67 pages, pages 49-50 and 64-65 (onshaku), TongGuOCR through Local OCR's gateway:
66 s for four pages including the image downloads. Only those pages changed in the saved file, ids stayed unique, and
one undo restored text and regions. By eye the glosses came out far better than the text they replaced; not counted.

**The body text of the same pages changes too**, and not only for the better: TongGuOCR writes variant glyphs as printed
(變 became 𠮓 or 变, 會 became 㑹) and read 日 as 曰 once.

**Whole columns go missing on body pages as well.** Reading pages 46-50 in a second run, the list of possibly skipped
lines named one full column on p. 46 and three on p. 48 (about 18 characters each; not checked against the images).
Replacing such a page loses text it had, so the list has to be gone through before saving.

**Pages that would lose a long line are left out of the replacement** until the user ticks them. A line is lost when
under 30 % of its characters are matched by a longest common subsequence of the page's present text and the reading.
Measured on 039-03 pp. 44-53, 64, 65 with both engines (23 readings; p. 65 gave 422 with PaddleOCR-VL): the four skipped
columns (one on p. 46, three on p. 48, all by TongGuOCR) had 0-5 %, lines that were only misread 50 % or more.
Rejected: the list of possibly skipped lines as the signal (it holds the title in the fold, which is not in the text,
and exists for TongGuOCR only); the share of character pairs found anywhere on the page (63 % for the skipped column of
p. 46, because the passages run parallel). Limits: one book; lines under 8 characters are not judged; a reading in
another order can be held back without need.

Correction, same day, from a review of the code: only Chinese characters were counted, so a kana or Latin page could lose
a line without a word. Kana and Hangul now count like characters, and 20 letters of an alphabet make a long line. A page is
also left out when fewer than 80 % of its characters were read, or when the engine reports that it stopped part-way. The
20 letters and the 80 % are guesses, tried on made-up lines only.

**Decisions.**
- Replace, not append. The one-page dialog used to append, which doubled the text of a page that had some; users
  reported it the same day (for PaddleOCR-VL too), so it now replaces as well.
- Nothing changes until the user applies, all pages go in as one edit, and nothing is saved automatically.
- Pages with a status or typed lines are skipped by default.
- Lines "skipped" in the same words on three or more pages are not reported: that is the holder's label.

**Panels, not dialogs.** The first version of both the one-page and the many-page OCR was a modal dialog. It asked the
user to compare the reading with the image while covering the image, and closing it threw the readings away. Both are now
panels beside the image, chosen from an icon rail at the left edge (as in Mirador and Kasane), with the present text and
the reading side by side and the lines that would be lost framed in red on the image. They stay mounted while another
panel is shown, so a run goes on. A page edited after it was read is left out until it is ticked again.

**No header bar in the OCR editor (2026-12-18).** With the rail in place, the same question was asked of every other
control: does it have to be in view all the time? Only saving, the way back to the book list and the name of the open file
do; undo and "add line" stay above the text because they act on it. Opening, downloading, the book's status and assignee,
the settings (text size, spacing, layout, colors, language) and the account are used now and then, so they became panels,
and the bar was removed. The engine is chosen in the OCR panels only. A document without a place to be saved to is
downloaded by the same Save button, which says "Unsaved" while there are edits: without the bar nothing else would remind
the user. The genetic editor still has its own bar.

**Leaving with unsaved work.** Links asked before leaving, but the browser's Back and the documentation link did not; one
navigation blocker (`lib/use-leave-guard.ts`) now covers them all. "Unsaved" compares the document with the one last opened
or saved. It used to ask whether there was anything to undo, which was wrong for edits restored after sign-in, for a file
opened over the one from GitHub, and after undoing past a save.

**Positions.** When PaddleOCR-VL runs away (422), it is asked once more with the image at 11/12
of the size. Four pages (001-01 p. 26; 039-03 pp. 50, 64, 65) at JPEG quality 92 and 85, runaways out of 8 per width:

| 2400 | 2300 | 2200 | 2000 | 1800 | 1600 | 1400 |
|---|---|---|---|---|---|---|
| 1 | 1 | 0 | 2 | 1 | 2 | 1 |

All but one of them are the same page (001-01 p. 26), so this shows that 2200 rescues it, not that 2200 never fails.
The first idea, 2000, failed on it at both qualities. Reading the two halves of the opening separately worked every time
but was not used: a line on the fold would be cut. When the second try fails too, NDL Koten OCR gives the positions.

**Not done.** Recording in the TEI header which engine read which page. The repository this was made for rebuilds its
headers with a script, which would drop such a record.

## 2026-12-18 (evening): a whole book in one run, and what it should have left out

**The run.** 039-03, all 67 pages, TongGuOCR, on the production site, not signed in, through a script that drives the
panel. 20 min 53 s; a page took 16.7 s (median), 47.7 s at most. All 134 calls answered 200. 51 pages were to be replaced,
16 were held back (15 for a missing long line, one for its length). After the replacement: no duplicate ids, no dangling
references, no change on the pages held back, and one undo gave back the file byte for byte.

**Two kinds of page were replaced that should not have been.**
- Blank leaves. On pp. 2 and 66 (endpapers; the print of the other side shows through on p. 2) TongGuOCR returned 三
  4,096 times, its output limit. P. 67 holds only the holder's label, read as five lines of one character. The check on
  the amount of text did not see them because it needs 20 characters to compare with.
- Pages that lost their regions: p. 36 (20 of 20 lines without a position) and p. 34 (12 of 23). On every other page that
  had regions the share was under 10 %.

**Why p. 36 had no positions.** PaddleOCR-VL ran away as well, but the app answered 200 with 通志卷三三三… as one
line, so the second try, made only after a 422, never came.

**Changes.**
- One letter 20 times in a row is a loop, not text. Such a reading is not used, and when it comes from PaddleOCR-VL it is
  handled like a 422: once more at 11/12 of the size, then NDL Koten OCR.
- A page is left out at first when more than 20 % of its lines came without a position and it has regions now.
- A page without text is left out at first, if no more than 20 % of the pages of the book are without text. Without that
  condition a book that has never been read would be left out as a whole.

**The same pages again with the changes** (a local build): 2 and 66 "broke down", 34 and 67 left out. P. 36: PaddleOCR-VL
ran away at the smaller size too, NDL Koten OCR then placed all 20 lines, and the page is replaced.

**Limits.** One book. The two 20 % are guesses that fit it. A loop of two or more characters is not recognized. The glosses
on the right half of p. 34 were not in PaddleOCR-VL's reading at all, so that page still has to be done by hand. Whether
the changed glyphs (念 to 𫝹 47 times, 會 to 㑹 21 times, and so on) agree with the print has not been counted.

## 2026-12-19: boxes taken from the wrong column

**Report.** On 020-02 p. 24 (dharani with many numbers and 二合 in small type) the regions looked less accurate than in
Local OCR. Local OCR shows only the text of TongGuOCR, no regions. The text was nearly the same in both, and
PaddleOCR-VL's boxes were mostly right. What went wrong was the matching: it took the most similar pairs first, anywhere on
the page, and 二, 合 and 四十 occur many times. A line whose own box was missing took one from another column.

**Change** (`lib/ocr/align.ts`). Lines of three characters or more are matched first, in order (a weighted longest common
subsequence). Shorter lines are looked for only between the long ones around them. A line still left is placed out of order
only if one box fits it and it is the only line that fits the box.

**Measured** on the same readings, old → new. "Right" and "wrong" are boxes on or off the TEI zone of the line, where the
text could be aligned with the TEI. "Jumps" are consecutive placed lines whose boxes do not go down a column or on to the
next one; it is a rough measure, and interlinear notes cause some jumps on a page that is right.

| page | lines | with a box | right | wrong | jumps |
|---|---|---|---|---|---|
| 001-01 p. 10 (proofread) | 20 | 20 → 20 | 20 → 20 | 0 → 0 | 0 → 0 |
| 177-03 p. 10 (proofread) | 20 | 20 → 20 | 20 → 20 | 0 → 0 | 0 → 0 |
| 001-01 p. 26 (proofread) | 76 | 67 → 67 | 67 → 67 | 0 → 0 | 9 → 9 |
| 020-02 p. 24 | 216 | 179 → 177 | 60 → 65 | 16 → 11 | 22 → 2 |
| 020-02 p. 24, right half | 82 | 67 → 60 | 9 → 10 | 6 → 3 | 16 → 1 |
| 020-02 p. 23 | 46 | 40 → 40 | 35 → 35 | 0 → 0 | 0 → 0 |
| 020-02 p. 23, left half | 47 | 19 → 18 | 14 → 15 | 2 → 0 | 3 → 1 |

The halves of the three proofread pages did not change either. The TEI of 020-02 is not proofread, so its "wrong" includes
errors of the TEI.

**Rejected.** Without the last step (out of order if unambiguous) 001-01 p. 26 lost 4 of its 67 boxes, all of them right.

**Limits.** Two books of plain text and onshaku, one of dharani; one reading each. Lines whose box PaddleOCR-VL did not give, or which it
joined with a neighbour, still have no region: 39 of 216 on 020-02 p. 24. The left half of that page was not compared in
this run, because PaddleOCR-VL failed on it twice.

## 2026-12-19: boxes from a line detector in Local OCR

Local OCR gains a mode for TongGuOCR that finds the lines first (the authors' own detector), reads the page in blocks of
several lines, and returns text and boxes together (nakamura196/local-ocr#77, not released yet). It reports the mode in
`modes_ready` of `/v1/engines`.

**Change** (`lib/ocr/engines/tonggu-local.ts`). When `modes_ready` has `lines`, a whole page is read once in that mode. The
second reading by PaddleOCR-VL, the matching in `align.ts` and the list of skipped lines are not used then. Without it,
everything stays as it was.

**Measured** at the size the editor sends (2400 × 2400 pixels at most, JPEG), on 22 proofread pages: 20 with interlinear
notes and the two body pages above. CER as above, with punctuation left out on both sides.

| | whole page at once | in blocks |
|---|---|---|
| CER over all pages (7,490 characters) | 9.3 % | 7.4 % |
| lines of four characters or more with nothing similar in the reading | 10 of 484 | 7 of 484 |

Page by page the two are mostly level. The difference comes from four pages (CER 24.6 → 11.8 %, 14.7 → 4.7 %, 9.8 → 3.5 %,
34.8 → 28.9 %). Of the 802 lines read in blocks, 749 have a box on the proofread line with a similar text.

**Limits.** The boxes were not compared with the present way on these pages, only with the proofread ones. Reading takes
about two to three times as long as the text alone, against which the second reading is saved. Drawn ranges were not
measured, so they keep the older way. The engine was tested through Local OCR's own code, not from the browser.

## 2026-12-21: the comparison of two readings went round for ever

**Reported.** Reading the whole of 017-01 p. 39 of 酉蓮社本 (onshaku, many interlinear notes) froze the editor, whichever way
Local OCR read it.

**Cause.** Not the reading: TongGuOCR (text only) answered in 23 s with 100 lines. `compareLines` in `lib/ocr/batch.ts`
(#145) never ended. When one line of the page was read as two pieces with an unrelated line between them, the first piece
closed the row. If no line of the page was left when the second piece came, the loop added empty rows until memory ran out.

**Change.** A line read that is linked only to lines already passed gets a row of its own.

**Checked.** The TEI of the page (101 lines, 100 with text) against that reading: out of memory before, 150 rows in 7 ms
after, with every line on both sides once. 2,000 random pairs of short lines give every line once and in order (now a test).

**Limits.** Not run through the browser, nor with the reading that has boxes. A second piece in its own row can be chosen
together with the old line of the first, which would repeat its text.

## 2026-12-22: the readings of a book are kept in the browser

**Report.** A run over a whole book ended after about three hours and just over 50 pages, when an app closed (Local OCR or
the browser, not known). The readings were only in the memory of the page, so they were all lost.

**Change** (`lib/ocr/kept-readings.ts`). After every page the readings of the book go to `localStorage`, for the latest three
books. Each has a fingerprint of the page as it was (text, types, regions, image) and comes back only to a page that is
still the same, so a page replaced and saved gets nothing back. What was ticked or chosen line by line is not kept.

**Checked** with a production build in Chromium and made-up OCR replies: 4 of 10 pages read, the page crashed, the same file
opened again: 4 readings back, and "Go on" asked for the other 6 only.

**Rejected.** IndexedDB: more room, but a book is well under the limit of `localStorage`, which the drafts and bookmarks use
already. Matching pages by id: some ids are made anew when a file is opened.

**Limits.** Not tried with a real run of a whole book. When the browser itself dies, the last seconds may not have been written.
The memory of Local OCR's server, which may be why the run ended, is a change in that repository.

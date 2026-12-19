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

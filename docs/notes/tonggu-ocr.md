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

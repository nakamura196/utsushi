# Plan: baselines and a typeset view in the genetic editor

Status: 2026-12-01, Order of work 1–5 implemented and verified (`tei-iiif-editor` branch `plan-baselines` and `timeline` branch `feat/typeset-lines`; not yet deployed). Editor unit tests (446), real-data round-trip (21 pages from 2026-11-30 backup), local E2E (`e2e/genetic-baselines.spec.ts`), visual review, spec audit, and `ge-viewer` unit tests (29) + browser verification with generated Profile v2 XMLs (`2024_03`, `ms_fr_00225_f063v`) passed. Decided with the author: implement first with the defaults below (one baseline per physical line across stages, horizontal adjustment only, plain serif, page size with per-line/word override, overlaps flagged only), then show the result to Iida-san and ask the questions at the end.

## Request

From Iida-san (Rousseau project), meeting of 2026-11-24, request group A:

| Item | Request |
|---|---|
| Rectangles | Keep the current rectangle tool as it is |
| Baseline | Set a virtual horizontal baseline for each line |
| Association | Link each string's ID to a baseline |
| Font | Use a roman (book) typeface, not a script one |
| Text size | Do not derive the size from the height of each rectangle |
| Position | Adjust where the text is shown independently of the physical rectangle |
| Data | Keep the existing IDs, zones and writing-stage information |

Groups B (folio size in mm, origin, coordinates converted to mm) and C (rules R01–R07 for
inferring the order of writing) are separate plans. This plan keeps everything in image
pixels, so B's conversion applies to baselines and positions in the same way as to signs.

## What readers see today

The ge-viewer (timeline, `utils/teiUtils.ts`) prints each rectangle's `seg` at the rectangle:
`font-size` = rectangle height (enlarged by a third when the word has no ascender or descender),
`textLength` = rectangle width with `lengthAdjust="spacingAndGlyphs"`, so glyphs are stretched
or squeezed to fill the box, and an optional script font (Dancing Script). A tall box gives big
letters, a long box gives wide letters, and words on one line do not share a baseline. This is
what the request asks to replace.

## Decisions

**1. A line is a page-level object, not part of a layer.** Layers are writing stages. One
physical line holds words from several stages (a word struck out in stage 1, its replacement
above in stage 2 is a different line). So lines sit beside the layers, and a sign keeps its
layer exactly as now.

**2. Signs are not changed.** The line points to its signs. No attribute is added to or removed
from an existing sign zone, so IDs, rectangles, polygons, layers and `listChange` stay as they
are (the "Data" item), and a reader that ignores lines sees the page as before.

**3. The typeset position belongs to the line.** Each line lists its words in visual order, and
each entry may carry its own x position and size. Without them, the word starts at its sign's
left edge and uses the line's size.

### TEI

Checked with `jing` against `tei_all.rng` (P5 4.3.0, the copy on hand; to be re-checked with 4.12.0
as for profile v1):

```xml
<encodingDesc>
  <tagsDecl>
    <!-- existing layer colours ... -->
    <rendition xml:id="ts_page" scheme="css">font-size: 40px</rendition>
  </tagsDecl>
</encodingDesc>
...
<surface ulx="0" uly="0" lrx="3117" lry="4745">
  <graphic url="..."/>
  <zone type="layer" xml:id="L_...">  <!-- unchanged -->
    <zone type="sign" xml:id="z_a" ulx="210" uly="352" lrx="388" lry="401"><seg>rien</seg></zone>
    <zone type="sign" xml:id="z_b" ulx="402" uly="349" lrx="470" lry="398"><seg>de</seg></zone>
  </zone>
  <zone type="lines" rendition="#ts_page">
    <zone type="line" xml:id="ln_k3f9a2c1" n="1">
      <path type="baseline" points="200,392 2890,392"/>
      <zone type="word" corresp="#z_a"/>                       <!-- at the sign's left edge -->
      <zone type="word" corresp="#z_b" ulx="420"/>              <!-- moved right -->
    </zone>
    <zone type="line" xml:id="ln_p0q7m4d2" n="2" style="font-size: 32px">  <!-- an interlinear line, smaller -->
      <path type="baseline" points="380,330 760,330"/>
      ...
    </zone>
  </zone>
</surface>
```

- `zone[@type='lines']` (one per surface, after the layers) holds `zone[@type='line']` in top-to-bottom order.
  `@n` is the line number shown to people; `@xml:id` = `ln_` + 8 random letters/digits, as new sign ids.
- Baseline: `path[@type='baseline']` with two points at the same y. A path rather than a single y so that a
  slanted baseline can be allowed later without a new format.
- Membership and order: `zone[@type='word']/@corresp` = one sign. A sign is in at most one line (the reader
  rejects a file that breaks this, so it becomes read-only, not silently changed).
- Size: page default in `tagsDecl/rendition` (`ts_page`), overridable per line or per word with `@style`
  (`font-size: <n>px`, in image pixels, so it scales with the image).
- Position: `word/@ulx` = left edge of the typeset word, in image pixels. Absent = the sign's left edge
  (for a polygon, the leftmost point). Vertical position is the baseline; no per-word y (see question 3).
- Signs whose `seg` is a name (`seg[@type='label']`, profile v2 sign-kind proposal) are never put in a line.
- This and the sign-kind proposal go into the same profile version (`version="2"`), so files change version once.

**Rejected:**
- A `line` attribute on each sign (e.g. `zone/@synch="#ln_1"`). Touches every existing sign, and order inside
  the line would still have to be computed from x.
- Lines as a layer (a "lines" writing stage). Layers are stages; a line layer would show up as a stage in
  `listChange` and in the viewer's stage filter.
- TEI `sourceDoc` / `surface/line` markup. The documentary transcription model is the long-term target for
  genetic encoding, but it means re-encoding every page and the viewer; not needed for this request.
- A side file (`<page>.layout.json`). Two files to keep in step, and the published TEI would lack the layout.
- Keeping the current box-fitted text and only changing the font. The request is specifically that size and
  position stop depending on the box.

## Editor (tei-iiif-editor, genetic mode)

- **Baseline tool** (key B), next to Rectangle / Polygon / Line. Drag along the foot of the letters; the line
  is horizontal at the press point's y. On release, signs whose box crosses the baseline (or ends within a
  small margin above it) and overlaps its x range are offered as members, left to right; signs already in
  another line are not taken.
- **Lines panel** beside Layers: list of lines (number, word count), pick a line to highlight its words;
  add or remove the picked sign (button, or Shift-click on the image); move the baseline up/down by drag;
  renumber; delete a line (its signs are untouched).
- **Typeset view** toggle over the image: words drawn in a roman typeface on their baselines, at the page /
  line / word size, no stretching. In this view, dragging a word sideways sets its `ulx`; "reset position"
  removes it. Size fields for page, line and word. Overlapping words are flagged, not moved automatically.
- **Propose lines for a page** (for the 6,392 signs already drawn): group signs by the bottom of their boxes
  into candidate lines, show them as dashed baselines, accept all or one by one. Nothing is written until
  accepted.
- All through undo/redo and the same save path (one commit per save) as Stage 3.

## Viewer (timeline)

When a page has `zone[@type='lines']`, draw each line's words at baseline y, x = `word/@ulx` or the sign's
left edge, size from page / line / word, without `textLength`, in a roman font. Pages without lines keep the
current drawing. The font is bundled with the viewer (no Google Fonts request).

## Order of work

1. Profile v2 in the reader/writer (`lib/ge-profile.ts`): lines + `seg[@type='label']`, round-trip tests, the
   one-sign-one-line check; update ge_editor `docs/tei-profile.md`.
2. Baseline tool, lines panel, membership.
3. Typeset view with size and position.
4. Proposed lines from existing boxes (first measure on the converted pages how many lines the grouping gets
   right, before building the screen).
5. Viewer.

Dependency: Iida-san can use this only on pages in the private work repository, i.e. after Stage 5 (data move
from Firestore). ge_editor cannot hold lines; once a page has lines it must not be edited in ge_editor.

## Questions for Iida-san

1. Is one baseline per physical line, shared by all writing stages, right? Interlinear additions get their own line.
2. Must every word belong to a line, or may some (marginal notes, isolated words) stay outside?
3. Is horizontal adjustment enough, or must a word also be raised or lowered relative to its baseline?
4. Which typeface (a plain serif, or one close to 18th-century printing)? One size per page, or per line?
5. When typeset words overlap, should the editor shift them, or only show the overlap?

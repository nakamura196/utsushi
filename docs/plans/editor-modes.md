# Plan: editor modes (OCR correction, genetic edition, more later)

Status: 2026-11-18. Stages 1, 2 and 3a implemented (see "as built" sections below); 3b onwards not started.

## Why

tei-iiif-editor today has one way of working: correct OCR output line by line over IIIF images
(Toyo Bunko, daily production). The genetic-edition editor (ge_editor, Nuxt + Firestore, used by the
Rousseau project) is to move in here, and more ways of working may follow. Each needs its own screens,
but they share sign-in, GitHub storage, the image viewer and the TEI parser.

## Decision: the mode belongs to the data, not to the entrance

A repository (or a folder in it) declares its mode in a small file at its root:

```json
// .tei-editor.json
{ "mode": "genetic", "profile": "ge-v1" }
```

- No file → the current OCR-correction mode. Toyo Bunko repositories need no change.
- Opening a file in a repository with `"mode": "genetic"` opens the genetic editor.
- Choosing a mode happens once, when a project (repository) is created, not every time someone signs in.

Rejected: picking the mode on the home page each time. Someone could open genetic-edition TEI in the
OCR editor and save, which would drop the layer markup. The mode would also have to be remembered by
people rather than by the data.

Rejected: one deployment per mode (e.g. a separate Worker on ge-editor.ldas.jp). Two production sites,
two GitHub OAuth Apps and two deploys to keep in step, for no gain once the mode comes from the data.
A host name like ge-editor.ldas.jp can still be a doorway that redirects to the right repository.

## Constraints

- tei-editor.ldas.jp is used daily by Toyo Bunko staff. Each mode is a separate lazy chunk; the OCR
  mode must not load genetic-mode code. Deploys stay manual (see CLAUDE.md).
- Work repositories are private. Publishing copies a pinned commit to a public repository; the
  ge-viewer reads only public files (`?u=<raw URL>`).
- Ops data (assignee, status) is not written into TEI.

## Repository layout for book-based modes

```
.tei-editor.json
<book>/book.json        title, holder, shelfmark, page order, optional IIIF manifest URL
<book>/<page>.xml       one TEI file per page; image in facsimile/surface/graphic
<book>/images/<page>.jpg  only for uploaded images (shrunk to ~4000 px long edge, no Git LFS)
```

The canvas URI is stored only when the source has a manifest. A DTS collection JSON is generated from
the folders in the public repository (GitHub Actions).

## Stages

1. Mode mechanism: read `.tei-editor.json`, route to a mode, lazy chunks, tests that the OCR mode is unchanged.
2. Book view: list books and pages from the layout above; "add book", "add page" (pick a canvas from a
   manifest, paste an image URL, or upload an image).
3. Genetic editor: layers, zones and mappings as in TEI profile ge-v1 (ge_editor `docs/tei-profile.md`).
4. Page OCR with Google Cloud Vision through the API Worker (key only in the Worker; result stored as a
   separate file next to the page). Gallica and BGE refuse Vision's own fetch, so the Worker sends image bytes.
5. Data move: ge_editor's 18 Firestore tasks → books/pages in the private work repo (canvas mapping table,
   manifests in iida/backups/manifests-2026-11-18).
6. Publish to the public repository + DTS JSON; ge-editor.ldas.jp becomes a doorway, old editor read-only,
   existing `/xml/*` URLs kept working.

## Stage 1 as built (2026-11-18)

- `apps/editor/lib/editor-mode.ts` reads `.tei-editor.json` from the repository root (default branch) through
  the existing `/api/github/files` route. Modes: `ocr`, `genetic`; `profile` is an optional string.
  Only the repository root is read for now, not folders inside it.
- `apps/editor/src/pages/EditorModeSwitch.tsx` is the `/editor` route. It lazy-loads either the OCR editor
  (`src/pages/Editor.tsx`, not changed) or the genetic page (`src/pages/GeneticEditor.tsx`, a placeholder
  that opens and saves nothing until Stage 3).
- When the OCR editor opens with no lookup: no GitHub file in the URL (samples, local files, bundles), or
  signed out. With a GitHub file and a session: after the lookup, if there is no file (404) or it says `ocr`.
- No fall back to OCR on doubt: an unreadable file, an unknown mode or a failed request (other than 404)
  shows an error with "try again". While the session is still loading, nothing opens.
- One lookup per repository per page load (cached; failures are not cached). The OCR chunk is fetched in
  parallel with the lookup, so a Toyo Bunko file waits for one extra GitHub request, not for a chunk after it.
- After "save to a new location" the OCR editor stays mounted while the new repository is looked up.
- Build: OCR chunk 332.14 kB (main: 332.10 kB); genetic chunk 0.71 kB, separate; first load +4 kB
  (switch and messages). The OCR chunk contains no genetic-mode code.
- Not covered by automated tests: the real signed-in path against GitHub (the signed-in e2e specs need a
  live sign-in). Check by hand on `pnpm preview:cf` before deploying.

## Stage 2 as built (2026-11-18)

- `/books?owner=&repo=` lists the books; `/books?owner=&repo=&book=` shows one book's pages in order
  (`src/pages/Books.tsx`, its own lazy chunk, 34 kB). It only works on repositories whose
  `.tei-editor.json` says `genetic`; any other repository gets a message and nothing can be written.
  The GitHub page shows a link to the book view when the selected repository is a genetic one.
- `book.json`: `{ "title", "holder"?, "shelfmark"?, "manifest"?, "pages": [...] }`. Keys the editor
  does not know are kept when it rewrites the file. Page and folder names: lower case, digits, `.`, `_`, `-`.
- Add pages (`components/books/AddPagesDialog.tsx`), always appended at the end:
  - from the manifest: tick canvases (several at once); the whole image, the left or right half,
    or both halves. Halves are IIIF region URLs; the two widths add up to the image width.
    Names come from the canvas label, or from the image file name when the label is only a counter
    (BGE: "Image 1 sur 86" → `ms_fr_00225_0001_plat_superieur`). Canvases already in the book are marked.
  - by image address: a IIIF image or region URL, a `info.json`, or a plain image. The size is read by loading it.
  - by upload: shrunk in the browser to at most 4000 px on the long edge (JPEG 0.9), stored at
    `<book>/images/<page>.jpg`, referenced from the TEI as `images/<page>.jpg`. Shown in the private
    repository by reading it through the API.
- A new page is an empty GE Editor TEI profile v1 file (no layers). Two optional additions to the profile:
  `facsimile/@sameAs` = manifest, `surface/@sameAs` = canvas. `profileDesc` is left out until the
  first layer, because an empty `listChange` is not valid TEI. This needs adding to ge_editor `docs/tei-profile.md`.
- Writing: one commit per action (`lib/github-commit.ts`): page TEI + image + updated `book.json` go into
  one tree, and the branch is moved without force. If someone else committed in between, GitHub refuses
  and everything is prepared again from the new head (up to 3 times), so `book.json` is never overwritten
  with a stale copy. The API Worker now also allows `POST git/blobs` (for uploaded images).
- The book page lists pages that `book.json` names but whose file is missing, and TEI files in the
  folder that `book.json` does not list.
- Checked 2026-11-18 from a page on another site: the Gallica (P 7075 (1), 484 canvases, Image API 1.1)
  and BGE (Ms. fr. 225, 86 canvases, Image API 2) manifests load (CORS), and the generated URLs
  (whole, half, `!200,200` thumbnail with `default.jpg`) return images from both.
- Build: OCR editor unchanged in total (332 kB, now Editor 264 kB + a shared dialog chunk 68 kB);
  first load +7 kB (mostly messages).
- Not done: reordering or deleting pages, editing book metadata, creating a genetic repository
  (`.tei-editor.json` is still made by hand).
- Signed-in check against real GitHub: `pnpm smoke:books` (`e2e/books.signed-in.spec.ts`) adds a book and
  pages by all three ways to the private throwaway repository `nakamura196/tei-iiif-editor-books-test`
  (`{"mode": "genetic"}`), then checks the commits, book.json and the page TEI. Passed 2026-11-18
  (BGE Ms. fr. 225 manifest, a Gallica image, an uploaded PNG). Each run adds one `smoke-<time>` folder.
  `pnpm smoke:browser` (OCR save) also passes; it now allows the expected 404 for a missing `.tei-editor.json`.

## Stage 3: design (2026-11-18)

Measured first: ge_editor's 18 Firestore tasks, converted with `scripts/tei/convert-backup.ts`, hold 49 layers and
6,392 signs: 5,209 rectangles, 1,067 polygons, 112 freehand lines, 4 polylines. Every sign has a `seg`; 443 have tags
(`@ana`), 28 notes; 88 signs name a layer other than the one they are stored in (`@corresp`); 11 layers are unlisted.
Annotorious v3 (already used by the OCR editor) can draw rectangles, polygons and polylines, but not freehand lines.

- **Open only what can be written back.** A page is read into a model (`lib/ge-profile.ts`) and immediately written
  back; the two are compared in canonical form (element paths, sorted attributes, non-blank text, comments and
  processing instructions). If they differ, the page is shown but can never be saved from the editor. Without this,
  saving a page that holds markup the editor does not know (a hand edit, a later profile addition) would drop that
  markup silently.
- **One writer.** The writer reproduces ge_editor's `buildProfileTei` and Stage 2's `buildPageTei` text exactly.
  tei-iiif-editor becomes the owner of the profile code; ge_editor's copy is frozen once the data has moved (Stage 5).
- **Saving (3b onwards) works like Stage 2:** one commit per save through `lib/github-commit.ts`, no editing lock.
  If the page changed on GitHub since it was opened, the save stops and says so.
- **Freehand lines are shown and their text, tags and notes can be edited, but they cannot be redrawn** (1.8 % of
  signs). Whether drawing them is needed is to be asked of the people using the editor.
- From ge_editor's sign list, the first versions carry text, tags, notes and order. Bulk operations on ticked signs,
  "focus" and position nudging wait until users ask for them.

Split into four PRs, each usable on its own:

- 3a: show a page: layers (toggle), signs (list, on the image, pick from either), the round-trip check. Saves nothing.
- 3b: edit text, tags, notes and order of signs; save.
- 3c: draw, reshape and delete rectangles, polygons and polylines.
- 3d: layers: add, rename, colour, reorder; the order of writing stages (`listChange`).

## Stage 3a as built (2026-11-18)

- `lib/ge-profile.ts`: `parseGePage`, `serializeGePage`, `canonicalLines`, `firstDifference`, `openGePage`
  (returns `editable: false` with the first differing line when the round trip is not exact).
  Coordinates are kept as numbers and written with `String(n)`, so `10.50` in a file counts as a difference
  (the page becomes read-only rather than being rewritten).
- `lib/ge-view.ts`: the tile source (only a whole-image IIIF request is swapped for the tiled `info.json`; a region
  request or a plain image is loaded as one picture, because sign coordinates are in the graphic's own pixels),
  and hit-testing (smallest shape under the point; lines within 6 screen pixels).
- `src/pages/GeneticEditor.tsx` + `components/genetic/GeViewer.tsx`: the signs are one SVG overlay whose viewBox is
  the surface size, laid over the image's bounds. Clicks come from OpenSeadragon's `canvas-click` and are hit-tested,
  because OpenSeadragon captures the pointer. Unlisted layers are listed but hidden at first. The picked or hovered
  sign is drawn in a strong orange, since GE Editor's layer colours are often pale.
- Checked: all 18 converted ge_editor pages round-trip exactly
  (`GE_TEI_DIR=<dir> pnpm vitest run __tests__/lib/ge-profile.test.ts`; the files are not committed), and so does
  an empty Stage 2 page. Screenshots of a Gallica page (tiled `info.json`, 452 signs) and a BGE half page (region
  URL, 375 signs) show the shapes in place.
- Signed-in check: `pnpm smoke:genetic` (`e2e/genetic.signed-in.spec.ts`) writes two pages into
  `nakamura196/tei-iiif-editor-books-test` (one with an image stored in the repository, one with a comment), then
  checks layers, sign list, toggling, picking on the image and the "cannot be saved" notice. Passed 2026-11-18.
- Build: genetic editor chunk 20 kB (was 0.7 kB); the OCR editor chunk is unchanged (264 kB) and holds no
  genetic-mode code.
- Found for Stage 5: one converted page (`MsCH_96r`) has a root-relative graphic `/data/images/...`; the editor
  reads such a path from the repository, so the data move must turn it into a real URL or an uploaded image.

## Stage 3b as built (2026-11-18)

- `lib/ge-edit.ts`: `updateSign` (text, tags, notes), `moveSign` (one place up or down within its layer: the order
  of signs is the reading order), `parseTags` (tags are typed separated by spaces; `@ana` is a list of tokens, so a
  tag cannot hold a space; duplicates dropped), `hasChanges` (compares the files the two pages would write).
- `lib/book-store.ts` `savePage`: one commit (`Edit <path>`) through `commitFiles`. Inside the commit, at the head,
  the file must still be exactly the text that was opened (or last saved); otherwise nothing is written and the
  editor says the page was changed on GitHub, keeping the edits on screen. A removed file counts as changed. The save
  sets `revisionDesc/change[@type="modified"]/@when` (no milliseconds, as Stage 2's `created`).
- `components/genetic/SignEditor.tsx`: the picked sign's text, tags, notes (add, edit, remove) and Move up / Move
  down. Disabled on a page that does not round-trip, which also has no Save button.
- Page: Save (also Ctrl/⌘+S), "Unsaved changes" / "Saved", Discard changes (asks first). Leaving by the back link
  with unsaved edits asks first; closing or reloading the tab triggers the browser's own warning.
- Checked: unit tests (edits round-trip, including `<`, `&`, quotes, line breaks and empty notes; `savePage` stops on
  a changed or removed file and writes nothing). `pnpm smoke:genetic` now also edits a sign (text, tags, a note with
  markup characters, order), saves, reads the file back from GitHub, saves a second time with Ctrl/⌘+S, checks that
  a page that does not round-trip cannot be edited, and that a save stops when someone else saved the page in
  between (the other person's file is left as it was). Passed 2026-11-18. `pnpm smoke:books` now ignores the expected
  404s for folders without `book.json` (left by the genetic smoke runs).
- Not done: moving a sign to another layer (with 3d), undo/redo, and editing several signs at once.

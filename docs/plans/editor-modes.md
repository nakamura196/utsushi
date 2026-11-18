# Plan: editor modes (OCR correction, genetic edition, more later)

Status: 2026-11-18. Stages 1 and 2 implemented (see "as built" sections below); later stages not started.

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

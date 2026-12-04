# Public sample repositories and trying Utsushi without signing in

Status: C and B implemented (2026-12-04, uncommitted); the D row layout is in `feat/rename-utsushi-ui` (uncommitted); A, E and the rest of D to do. Branch `plan/public-trial`, on top of `feat/rename-utsushi-ui`.

## Goal

1. One public sample data repository per editing mode. It is the demo, the source of the top-page
   thumbnails and videos, and the model of how to lay out a repository for that mode.
2. Anyone can open a **public** repository in Utsushi and use every screen without a GitHub account.
   Nothing is saved; the screen says so.
3. A signed-in user who opens a repository they cannot write to gets the same "trial" screen instead of a
   save that fails.

Non-goals: saving for anonymous users (to a fork, to the browser), private repositories without signing in.

## Current state (checked 2026-12-04)

- All GitHub logic runs in the browser through an Octokit whose base URL is `/api/gh`
  (`browserOctokit` in `lib/github-routes.ts`). The Worker (`worker/src/gh.ts`) adds the user's token and
  passes the call on. Without a session it answers 401 `NO_SESSION` (`worker/src/app.ts`).
- `/github`, `/books`, the genetic editor and the OCR editor's GitHub path all stop at "sign in" when
  signed out.
- Nothing reads `permissions.push` from `GET /repos/{owner}/{repo}`; a user without write access learns it
  only when the save fails.
- `/api/iiif-proxy` is open; `/api/iiif-manifest` needs a session (it is only used when adding pages).

## Design

### A. Sample repositories

One small public repository, marked as a GitHub **template repository** ("Use this template" makes a copy
with its own history), with one folder per mode. Changed on 2026-12-04 from three repositories, once a folder
could carry its own `.tei-editor.json` (docs/plans/editor-modes.md, "Per-folder configuration"):

| Folder of `nakamura196/utsushi-samples` | `.tei-editor.json` | Content |
|---|---|---|
| `ocr/` | none (the default OCR editor) | 4 TEI files, one per page image, with `facsimile` and line zones |
| `books/` | `{"mode":"ocr","books":{"layout":"file-per-book","dir":"docs"}}` | 3 books, one TEI file each, `books/books-index.json`, statuses unset / in-progress / done |
| `genetic/` | `{"mode":"genetic","profile":"ge-v1"}` | 2 book folders with `book.json` and 2–3 pages, layers and notes |

The sample buttons on `/github` (signed out) open `ocr/`'s first file in the editor and the book lists of
`books/` and `genetic/` (`lib/sample-repos.ts`, `sampleHref`).

- Images: public domain IIIF from NDL Digital Collections (曲亭馬琴手簡, `info:ndljp/pid/2585164`, already
  used by `scripts/mode-thumbnails.mjs`) and one or two more, so the books list has variety.
  Before publishing, confirm each item's reuse terms on its NDL page and write them in each README.
- Transcriptions: our own (OCR with NDL koten OCR, then corrected by hand), CC BY 4.0. No Toyo Bunko data,
  no names of real workers in `revisionDesc` (the status history uses a placeholder account or ours).
- Each README: what the mode is, the folder layout, the config file, "open in Utsushi" links (anonymous trial
  and signed in), "Use this template" link, and the video.
- Why three, not one with several configs: the mode is set per repository by the root config file, and a
  repository that shows exactly one layout is the clearest model to copy.

### B. Anonymous read of public repositories

When there is no session, the browser talks to `https://api.github.com` directly, unauthenticated:

- `browserOctokit()` takes the session state: signed in → `/api/gh` (unchanged); signed out →
  `https://api.github.com`, no auth header, no CSRF header, `cache: 'no-store'` kept.
- GitHub's REST API allows CORS from any origin for unauthenticated GET, so no Worker is involved.
  The limit is 60 requests per hour **per client IP**. Going through the Worker instead would make every
  visitor share one Cloudflare IP's 60, and would spend the Workers free quota; so direct it is.
- File bodies come from `raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>` where possible (not counted
  against the 60). Listings, branches and trees still use the API.
  Expected cost of one trial: repo + branches (2), config (1), listing or books index (1–2), each opened
  file (0 with raw) — about 5–10 calls, so one person can try comfortably within the hour.
- Only reads. All write paths check `canWrite` (below) before calling GitHub.
- Private repository or unknown name while signed out: GitHub returns 404; show "not found, or private —
  sign in to open private repositories".
- Rate limit hit (403 with `x-ratelimit-remaining: 0`): show the reset time and "sign in to continue"
  (signed-in users get 5,000 per hour on their own token).
- Every new read path still carries the branch (`ref`), as for signed-in reads.
- `/github` without a session: no "my repositories" list; a field for `owner/repo` and the three samples
  as buttons.
- Pages that stop at "sign in" today (`/github`, `/books`, genetic, OCR from GitHub) render normally for a
  public repository.

### C. Trial mode (cannot write)

- `canWrite = signedIn && repo.permissions.push !== false`, read from `GET /repos/{owner}/{repo}`
  (`lib/repo-access.ts`, one request per repository and user, shared by every screen). Signed out it is always
  false. Signed in, only an explicit `push: false` turns writes off: an answer without `permissions`, a
  request still running and a failed request all leave writes on, so the check can never block the daily use
  (a save that really fails still says so).
- When false: a banner at the top, "Trial: changes are not saved. [Sign in] / [Use this template]" (the
  template link only for template repositories, `repo.is_template`); the save button, the status selector's
  commit, squash save, image upload and add-page are disabled with the same reason as a tooltip.
- Editing in memory still works (that is the point of trying). Leaving the page with changes warns as today.
- The OCR editor's local-file path is unaffected.

### D. Top page

- Each mode card gets "Try the sample (no sign-in)" → the sample opened in the right screen, and
  "Use this template".
- Thumbnails: `scripts/mode-thumbnails.mjs` stops answering `/api/gh/*` with made-up data and shoots the real
  sample repositories signed out (which is also an end-to-end check of B).
- Card layout: one mode per row, screenshot about 60% of the width, text beside it, alternating sides
  (phones: image above text). Measured at 1440 px: the screenshot goes from 340 to 680 px wide,
  where the UI text becomes readable. Two columns would give about 550 px and leave the third card alone
  on a row.
- Video per mode (after the sample repositories exist): the screenshot becomes the poster; a click loads the
  YouTube player in place (no iframe until clicked, so the page stays light and works without JavaScript as an
  image with a link to YouTube).

### E. Help and documentation: shared part and one part per mode, one file per topic

Current state: `/help` and `/documentation` are drawn from `HelpPage` and `Documentation` in
`messages/{ja,en}.json` (about 2,500 and 1,900 characters of Japanese, inside 55 KB of UI strings). The
help page mixes shared steps with the OCR editor's features ("OCR 校正の画面の機能"), and the documentation
describes only the OCR layout of TEI (`surface`/`zone`/`lb`). Genetic and the books list have a few numbered
steps under `Modes.<id>.help` and no data-format page.

Proposal:

- Move the prose out of the message files into Markdown, one file per topic and language:
  ```
  apps/editor/content/docs/
    common/                       # what every mode shares
      01-getting-started.{ja,en}.md   (sign in or not, open a file, local files)
      02-github.{ja,en}.md            (repositories, branches, saving, squash save, trial mode)
      03-image-viewer.{ja,en}.md
      04-repository-config.{ja,en}.md (.tei-editor.json, how a mode is chosen)
    modes/<id>/                   # one folder per mode in lib/editor-modes-catalog.ts
      01-using.{ja,en}.md             (the screen, step by step)
      02-data-format.{ja,en}.md       (the TEI the mode reads and writes; link to the sample repository)
  ```
  Numbers in the file names give the order; the first heading is the page title.
- Pages: `/docs` (overview: the shared topics, then one card per mode), `/docs/<topic>`,
  `/docs/modes/<id>`, `/docs/modes/<id>/<topic>`. A side menu lists both groups. `/help` and
  `/documentation` redirect to the matching new pages, so existing links keep working.
- Discovery by `import.meta.glob('/content/docs/**/*.md', { query: '?raw' })`: adding a mode's docs is adding
  a folder; adding a topic is adding a file. No list to keep in sync. A unit test fails when a mode in the
  catalog has no `01-using` in both languages, or a file has no counterpart in the other language.
- Rendering: `MarkdownContent` from the LDAS design system (`@nakamura196/react-ui`, as Awase does).
  Utsushi is on 0.3.0, which does not have it, so this waits for (or comes with) the move to 0.5.x
  planned after the rename. No new markdown dependency. Images go under `public/docs/`.
- Page layout: the same as Kasane and Awase (`src/components/layout/PageContainer.tsx` and `PageToc.tsx` in
  `~/git/iiif/iiif-kasane` and `~/git/genji/awase`, identical in both). The frame is `container mx-auto px-4`
  (same edges as the header and footer); the text is left-aligned and wraps at `max-w-3xl` (768 px); on `lg`
  and up a 224 px column on the right lists the page's h2 headings ("On this page"), follows the scroll and
  marks the current section; it is shown only when there are two or more h2. Port both components as they are
  (they are not in the design system yet; if a third app needs them, move them there).
  The docs add a left menu (shared topics, then one group per mode) on `lg` and up, and a select box above
  the text on phones. News detail pages use the same frame.
- UI strings (buttons, menus) stay in `messages/*.json`; only prose moves.
- `docs/DEVELOPMENT.md` "Adding a new editing mode" gains the step "add `content/docs/modes/<id>/`".

## Order of work

1. Trial mode for signed-in users without write access (C). Small, and useful already: today such a save fails.
2. Anonymous read (B), behind the same `canWrite`.
3. The three sample repositories (A); check B and C against them; Worker and e2e smoke tests that run signed out.
4. Help and documentation (E). Independent of B and C; can start any time, but the trial-mode and
   sample-repository pages are written after those exist.
5. Top page (D): row layout first (independent, can go with the current thumbnails), then real-repository
   thumbnails and sample links, then videos per mode.

## Decisions (2026-12-04)

- Any public repository can be opened without signing in, not only the samples.
- The one-mode-per-row top page goes into the rename PR (`feat/rename-utsushi-ui`).

## Open points

- Whether the samples live under `nakamura196` or a project organisation (`lib/sample-repos.ts` says
  `nakamura196` for now).
- Abuse: none of B goes through our Worker, so there is no new load on it. `/api/iiif-proxy` is already open.

## As built (B, 2026-12-04)

- `lib/github-anonymous.ts`: the session provider sets an "anonymous" flag before the status changes;
  `browserOctokit()` then targets api.github.com with `credentials: 'omit'`. `/api/github/files` reads a file
  from raw first (the `sha` is computed as git's blob id, so callers see the API's shape); a path ending in
  `.xml`/`.json`/… that raw does not have is answered 404 without an API call (most often a missing
  `.tei-editor.json`). Directory listings, branches and trees still use the API. Images in the book view come
  from raw.
- `EditorModeSwitch` asks `GET /repos` once up front (`useRepoAccess`), so a missing or private repository is
  reported signed out ("not found; private repositories open after you sign in"); a used-up limit reports the
  reset time. Both are snackbars from `components/GitHubNotices.tsx`.
- `/github` signed out: `components/github/PublicRepoPicker.tsx` (owner/name or a github.com URL, the samples,
  sign in). "Create new file" is hidden.
- Measured against real GitHub, signed out: opening a public OCR file (31 pages) cost **1** API call
  (`GET /repos`) and 3 raw reads; nothing reached `/api/gh`.

## As built (save dialog, step 1)

- In trial mode the save button stays enabled. Pressing it (and Ctrl/Cmd+S in the genetic editor) opens
  `components/TrialSaveDialog.tsx`: signed out "Sign in to save" with "Sign in and save", "Download XML",
  "Cancel"; signed in without push access "You cannot save to this repository" with "Download XML", "Cancel" and
  "Use this template" for template repositories. Step (2), "Save to your fork", goes at the marked place in that
  component. Signed out counts as trial mode at once, without waiting for the access check. The book-status
  selector and the Books page's add book / add pages stay disabled with the tooltip; `Header` now takes `saveTitle`
  (a tooltip only) instead of `saveDisabledReason`.
- Edits survive sign-in through `lib/save-draft.ts`: "Sign in and save" stores `{xml, baseSha?, baseHash, savedAt,
  editor}` in sessionStorage under owner/repo/branch/path, then calls `signIn`. When the same file loads again the
  draft is restored if it is at most 24 hours old and the file is the one the edits started from: by blob sha when
  both sides have one (the OCR editor does), otherwise by a hash of the opened text (the genetic editor, whose
  `readPageText` returns text only). The restored document is dirty and not saved; a snackbar says so. If the file
  changed, nothing is restored, the draft stays, and `components/DraftNotice.tsx` offers "Download your changes".
  Undo history starts fresh. All storage access is guarded.
- The OCR editor's URL effect can run twice for one file while the session settles, so the draft lookup is
  remembered for the file being opened (otherwise the second run found no draft and replaced the restored document).

## Tests

- Unit: `browserOctokit` picks the base URL by session; `canWrite`; every write entry point refuses when
  `canWrite` is false.
- e2e (signed out): open each sample, browse, open a file, edit, see the banner and the disabled save.
- e2e (signed in, read-only repository): same banner.
- Smoke against real GitHub, signed out: the three samples load with fewer than 15 API calls each.

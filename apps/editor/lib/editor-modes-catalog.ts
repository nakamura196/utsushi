// The editing modes and mode-dependent features, as presented to people on the
// top page (src/pages/Home.tsx) and the help page (src/pages/Help.tsx).
//
// Which editor actually opens is decided by the repository's `.tei-editor.json`
// (lib/editor-mode.ts, src/pages/EditorModeSwitch.tsx); this list only describes
// them. To present a new mode, add an entry here and its texts under
// `Modes.<id>` in messages/ja.json and messages/en.json, and a screenshot made by
// scripts/mode-thumbnails.mjs (see docs/DEVELOPMENT.md, "Adding a new editing mode").

import type { ComponentType } from 'react'
import { Library, PenTool, ScanText } from 'lucide-react'

export interface ModeCatalogEntry {
  /** Message namespace: `Modes.<id>.title`, `.description`, `.enable`, `.howToOpen`, `.help.1` … `.help.<helpSteps>`. */
  id: string
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  /** Page the top page links to (without locale). Omit when there is nothing useful to open directly. */
  href?: string
  /** What to write in `.tei-editor.json` to turn it on, shown as code. Omit when it needs no setting. */
  config?: string
  /**
   * Screenshot shown at the top of the card, under public/ (e.g. `/modes/<id>.webp`, made by
   * scripts/mode-thumbnails.mjs), with its alt text in `Modes.<id>.imageAlt`. Omit to show no picture.
   * The top page is public: only public data may appear in it.
   */
  image?: string
  /** Number of numbered steps under `Modes.<id>.help` on the help page. */
  helpSteps: number
}

export const MODE_CATALOG: readonly ModeCatalogEntry[] = [
  {
    id: 'ocr',
    image: '/modes/ocr.webp',
    icon: ScanText,
    href: '/editor',
    helpSteps: 4,
  },
  {
    id: 'genetic',
    image: '/modes/genetic.webp',
    icon: PenTool,
    href: '/github',
    config: '{ "mode": "genetic", "profile": "ge-v1" }',
    helpSteps: 5,
  },
  {
    id: 'books',
    image: '/modes/books.webp',
    icon: Library,
    href: '/github',
    config: '{ "mode": "ocr", "books": { "layout": "file-per-book", "dir": "docs" } }',
    helpSteps: 5,
  },
]

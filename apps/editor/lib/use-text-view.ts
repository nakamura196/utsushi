import { useEffect, useState } from 'react'

// Font sizes for the transcription lines (#43), smallest first. The full class
// names are written out so Tailwind includes them in the build.
export const TEXT_SIZE_CLASSES = ['text-sm', 'text-base', 'text-xl', 'text-2xl']
const DEFAULT_TEXT_SIZE = 1
const TEXT_SIZE_KEY = 'tei-editor-text-size'

/** Space around the lines, narrowest first. */
export type LineSpacing = 0 | 1 | 2 | 3
const DEFAULT_SPACING: LineSpacing = 3
const SPACING_KEY = 'tei-editor-line-spacing-4'
// Earlier choices, still read so that nobody's lines change: three steps ('0' is now 1,
// '2' is now 3), and before that only narrow ('1') or not.
const THREE_STEPS_KEY = 'tei-editor-line-spacing'
const COMPACT_KEY = 'tei-editor-compact-lines'

export const LEADING_CLASSES = ['leading-snug', 'leading-snug', 'leading-normal', 'leading-relaxed']
export const LINE_PADDING_CLASSES = ['px-2 py-0.5', 'px-2 py-0.5', 'px-2 py-1', 'p-3 lg:p-2']

export interface TextView {
  size: number
  spacing: LineSpacing
  setSize: (size: number) => void
  setSpacing: (spacing: LineSpacing) => void
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // localStorage unavailable (private mode etc.): the change holds for this visit.
  }
}

/** How the transcription lines look, kept per browser. */
export function useTextView(): TextView {
  const [size, setSize] = useState(DEFAULT_TEXT_SIZE)
  const [spacing, setSpacing] = useState<LineSpacing>(DEFAULT_SPACING)

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(TEXT_SIZE_KEY) ?? DEFAULT_TEXT_SIZE)
      if (Number.isInteger(saved) && saved >= 0 && saved < TEXT_SIZE_CLASSES.length) setSize(saved)
      const step = localStorage.getItem(SPACING_KEY)
      const old = localStorage.getItem(THREE_STEPS_KEY)
      if (step && /^[0-3]$/.test(step)) setSpacing(Number(step) as LineSpacing)
      else if (old && /^[0-2]$/.test(old)) setSpacing((Number(old) + 1) as LineSpacing)
      else if (localStorage.getItem(COMPACT_KEY) === '1') setSpacing(1)
    } catch {
      // localStorage unavailable: keep the defaults.
    }
  }, [])

  return {
    size,
    spacing,
    setSize: (next) => {
      setSize(next)
      store(TEXT_SIZE_KEY, String(next))
    },
    setSpacing: (next) => {
      setSpacing(next)
      store(SPACING_KEY, String(next))
    },
  }
}

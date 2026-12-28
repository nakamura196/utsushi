import { useEffect, useState } from 'react'

// Font sizes for the transcription lines (#43), smallest first. The full class
// names are written out so Tailwind includes them in the build.
export const TEXT_SIZE_CLASSES = ['text-sm', 'text-base', 'text-xl', 'text-2xl']
const DEFAULT_TEXT_SIZE = 1
const TEXT_SIZE_KEY = 'tei-editor-text-size'

/** Space around the lines, narrowest first. */
export type LineSpacing = 0 | 1 | 2
const DEFAULT_SPACING: LineSpacing = 2
const SPACING_KEY = 'tei-editor-line-spacing'
// Before there were three steps: '1' = narrow. Still read, so nobody's choice is lost.
const COMPACT_KEY = 'tei-editor-compact-lines'

export const LEADING_CLASSES = ['leading-snug', 'leading-normal', 'leading-relaxed']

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
      if (step === '0' || step === '1' || step === '2') setSpacing(Number(step) as LineSpacing)
      else if (localStorage.getItem(COMPACT_KEY) === '1') setSpacing(0)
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

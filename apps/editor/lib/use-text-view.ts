import { useEffect, useState } from 'react'

// Font sizes for the transcription lines (#43), smallest first. The full class
// names are written out so Tailwind includes them in the build.
export const TEXT_SIZE_CLASSES = ['text-sm', 'text-base', 'text-xl', 'text-2xl']
const DEFAULT_TEXT_SIZE = 1
const TEXT_SIZE_KEY = 'tei-editor-text-size'
// Narrow line spacing (more lines per screen).
const COMPACT_KEY = 'tei-editor-compact-lines'

export interface TextView {
  size: number
  compact: boolean
  setSize: (size: number) => void
  setCompact: (compact: boolean) => void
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
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(TEXT_SIZE_KEY) ?? DEFAULT_TEXT_SIZE)
      if (Number.isInteger(saved) && saved >= 0 && saved < TEXT_SIZE_CLASSES.length) setSize(saved)
      setCompact(localStorage.getItem(COMPACT_KEY) === '1')
    } catch {
      // localStorage unavailable: keep the defaults.
    }
  }, [])

  return {
    size,
    compact,
    setSize: (next) => {
      setSize(next)
      store(TEXT_SIZE_KEY, String(next))
    },
    setCompact: (next) => {
      setCompact(next)
      store(COMPACT_KEY, next ? '1' : '0')
    },
  }
}

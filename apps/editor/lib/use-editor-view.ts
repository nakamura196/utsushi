import { useEffect, useState } from 'react'

// Which side "next page" sits on. Books written vertically turn their pages
// right to left, so some people expect "next" on the left.
const REVERSE_KEY = 'tei-editor-page-nav-reverse'
const RAIL_HIDDEN_KEY = 'tei-editor-rail-hidden'
const RAIL_LABELS_HIDDEN_KEY = 'tei-editor-rail-labels-hidden'
const OVERVIEW_HIDDEN_KEY = 'tei-editor-overview-hidden'
const IMAGE_BUTTONS_HIDDEN_KEY = 'tei-editor-image-buttons-hidden'
const WHEEL_PANS_KEY = 'tei-editor-wheel-pans'
const TEXT_WIDTH_KEY = 'tei-editor-text-width'
const TEXT_HEIGHT_KEY = 'tei-editor-text-height'

export const DEFAULT_TEXT_WIDTH = 40
export const DEFAULT_TEXT_HEIGHT = 50
/** Limits of the text's share of the screen, across (beside the image) and down (below it). */
export const MIN_TEXT_SHARE = 15
export const MAX_TEXT_SHARE = 80

export interface EditorView {
  pageNavReversed: boolean
  setPageNavReversed: (on: boolean) => void
  railHidden: boolean
  setRailHidden: (on: boolean) => void
  railLabelsHidden: boolean
  setRailLabelsHidden: (on: boolean) => void
  /** The small picture of the whole page in the corner of the image. */
  overviewHidden: boolean
  setOverviewHidden: (on: boolean) => void
  /** The round buttons on the image: zoom, whole page, rotate. */
  imageButtonsHidden: boolean
  setImageButtonsHidden: (on: boolean) => void
  /** The wheel over the image moves it up and down instead of zooming. */
  wheelPans: boolean
  setWheelPans: (on: boolean) => void
  /** Width of the text beside the image, in percent. */
  textWidth: number
  setTextWidth: (percent: number) => void
  /** Height of the text below the image, in percent. */
  textHeight: number
  setTextHeight: (percent: number) => void
}

export const clampTextShare = (percent: number) => Math.min(MAX_TEXT_SHARE, Math.max(MIN_TEXT_SHARE, percent))

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // localStorage unavailable (private mode etc.): the change holds for this visit.
  }
}

/** How the editor is arranged, kept per browser. */
export function useEditorView(): EditorView {
  const [pageNavReversed, setPageNavReversed] = useState(false)
  const [railHidden, setRailHidden] = useState(false)
  const [railLabelsHidden, setRailLabelsHidden] = useState(false)
  const [overviewHidden, setOverviewHidden] = useState(false)
  const [imageButtonsHidden, setImageButtonsHidden] = useState(false)
  const [wheelPans, setWheelPans] = useState(false)
  const [textWidth, setTextWidth] = useState(DEFAULT_TEXT_WIDTH)
  const [textHeight, setTextHeight] = useState(DEFAULT_TEXT_HEIGHT)

  useEffect(() => {
    try {
      setPageNavReversed(localStorage.getItem(REVERSE_KEY) === '1')
      setRailHidden(localStorage.getItem(RAIL_HIDDEN_KEY) === '1')
      setRailLabelsHidden(localStorage.getItem(RAIL_LABELS_HIDDEN_KEY) === '1')
      setOverviewHidden(localStorage.getItem(OVERVIEW_HIDDEN_KEY) === '1')
      setImageButtonsHidden(localStorage.getItem(IMAGE_BUTTONS_HIDDEN_KEY) === '1')
      setWheelPans(localStorage.getItem(WHEEL_PANS_KEY) === '1')
      const width = parseFloat(localStorage.getItem(TEXT_WIDTH_KEY) ?? '')
      if (Number.isFinite(width)) setTextWidth(clampTextShare(width))
      const height = parseFloat(localStorage.getItem(TEXT_HEIGHT_KEY) ?? '')
      if (Number.isFinite(height)) setTextHeight(clampTextShare(height))
    } catch {
      // localStorage unavailable: keep the defaults.
    }
  }, [])

  const flag = (key: string, set: (on: boolean) => void) => (on: boolean) => {
    set(on)
    store(key, on ? '1' : '0')
  }

  const size = (key: string, set: (percent: number) => void) => (percent: number) => {
    const next = clampTextShare(percent)
    set(next)
    store(key, String(next))
  }

  return {
    pageNavReversed,
    setPageNavReversed: flag(REVERSE_KEY, setPageNavReversed),
    railHidden,
    setRailHidden: flag(RAIL_HIDDEN_KEY, setRailHidden),
    railLabelsHidden,
    setRailLabelsHidden: flag(RAIL_LABELS_HIDDEN_KEY, setRailLabelsHidden),
    overviewHidden,
    setOverviewHidden: flag(OVERVIEW_HIDDEN_KEY, setOverviewHidden),
    imageButtonsHidden,
    setImageButtonsHidden: flag(IMAGE_BUTTONS_HIDDEN_KEY, setImageButtonsHidden),
    wheelPans,
    setWheelPans: flag(WHEEL_PANS_KEY, setWheelPans),
    textWidth,
    setTextWidth: size(TEXT_WIDTH_KEY, setTextWidth),
    textHeight,
    setTextHeight: size(TEXT_HEIGHT_KEY, setTextHeight),
  }
}

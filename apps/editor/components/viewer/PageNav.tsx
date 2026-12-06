'use client'

import { useEffect, useState } from 'react'
import { ArrowLeftRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslations } from 'use-intl'

// Which side "next page" sits on, kept per browser. Books written vertically
// turn their pages right to left, so some people expect "next" on the left.
const REVERSE_KEY = 'tei-editor-page-nav-reverse'

interface PageNavProps {
  currentPageIndex: number
  totalPages: number
  onPageChange: (pageIndex: number) => void
}

/** Previous / next page buttons with text labels, and a switch that swaps their sides. */
export function PageNav({ currentPageIndex, totalPages, onPageChange }: PageNavProps) {
  const t = useTranslations('Editor')
  const [reversed, setReversed] = useState(false)

  useEffect(() => {
    try {
      setReversed(localStorage.getItem(REVERSE_KEY) === '1')
    } catch {
      // localStorage unavailable — keep the usual order.
    }
  }, [])

  const toggleReversed = () => {
    const next = !reversed
    setReversed(next)
    try {
      localStorage.setItem(REVERSE_KEY, next ? '1' : '0')
    } catch {
      // localStorage unavailable — the order still changes for this visit.
    }
  }

  const atFirst = currentPageIndex <= 0
  const atLast = currentPageIndex >= totalPages - 1
  const goPrev = () => onPageChange(Math.max(0, currentPageIndex - 1))
  const goNext = () => onPageChange(Math.min(totalPages - 1, currentPageIndex + 1))

  const buttonClass =
    'inline-flex items-center gap-0.5 px-1.5 py-1 text-xs rounded border border-[var(--ds-border)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors'

  // The left button points left, the right button points right; only the page each one opens changes.
  const left = reversed
    ? { onClick: goNext, disabled: atLast, label: t('nextPage'), testId: 'next-page-button' }
    : { onClick: goPrev, disabled: atFirst, label: t('previousPage'), testId: 'prev-page-button' }
  const right = reversed
    ? { onClick: goPrev, disabled: atFirst, label: t('previousPage'), testId: 'prev-page-button' }
    : { onClick: goNext, disabled: atLast, label: t('nextPage'), testId: 'next-page-button' }

  return (
    <div className="flex items-center gap-1 text-sm flex-shrink-0" data-testid="page-nav">
      <button
        onClick={left.onClick}
        disabled={left.disabled}
        title={left.label}
        aria-label={left.label}
        data-testid={left.testId}
        className={buttonClass}
      >
        <ChevronLeft className="w-4 h-4" />
        <span>{left.label}</span>
      </button>
      <span className="text-[var(--ds-fg-muted)] text-xs whitespace-nowrap px-1">
        {t('pageOf', { current: currentPageIndex + 1, total: totalPages })}
      </span>
      <button
        onClick={right.onClick}
        disabled={right.disabled}
        title={right.label}
        aria-label={right.label}
        data-testid={right.testId}
        className={buttonClass}
      >
        <span>{right.label}</span>
        <ChevronRight className="w-4 h-4" />
      </button>
      <button
        onClick={toggleReversed}
        title={t('pageNavReverse')}
        aria-label={t('pageNavReverse')}
        aria-pressed={reversed}
        data-testid="page-nav-reverse-button"
        className={`p-1 rounded-md transition-colors cursor-pointer hover:bg-[var(--ds-surface-2)] ${reversed ? 'text-[var(--ds-primary)] bg-[var(--ds-surface-2)]' : 'text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'}`}
      >
        <ArrowLeftRight className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

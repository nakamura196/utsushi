'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslations } from 'use-intl'

interface PageNavProps {
  currentPageIndex: number
  totalPages: number
  onPageChange: (pageIndex: number) => void
  /** "Next" on the left, as in books written vertically (chosen in the settings). */
  reversed?: boolean
}

/** Previous / next page buttons with text labels; the page number between them can be typed. */
export function PageNav({ currentPageIndex, totalPages, onPageChange, reversed = false }: PageNavProps) {
  const t = useTranslations('Editor')
  // The number being typed; null while the plain "24 / 111" is shown.
  const [typed, setTyped] = useState<string | null>(null)

  const atFirst = currentPageIndex <= 0
  const atLast = currentPageIndex >= totalPages - 1
  const goPrev = () => onPageChange(Math.max(0, currentPageIndex - 1))
  const goNext = () => onPageChange(Math.min(totalPages - 1, currentPageIndex + 1))

  // Full-width digits, as a Japanese input method gives them, count as digits.
  const page = typed === null ? NaN : /^\d+$/.test(typed.normalize('NFKC').trim()) ? Number(typed.normalize('NFKC').trim()) : NaN
  const valid = page >= 1 && page <= totalPages
  const startTyping = () => setTyped(String(currentPageIndex + 1))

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
      {typed === null ? (
        <button
          type="button"
          title={t('pageJumpHint')}
          onDoubleClick={startTyping}
          // Enter and Space on the focused button arrive as a click without a pointer.
          onClick={(e) => e.detail === 0 && startTyping()}
          data-testid="page-number"
          className="text-[var(--ds-fg-muted)] text-xs whitespace-nowrap px-1 py-1 rounded cursor-text hover:bg-[var(--ds-surface-2)]"
        >
          <span className="@max-[55rem]:sr-only">{t('pageOf', { current: currentPageIndex + 1, total: totalPages })}</span>
          <span aria-hidden className="hidden @max-[55rem]:inline">
            {currentPageIndex + 1} / {totalPages}
          </span>
        </button>
      ) : (
        <span className="inline-flex items-center gap-1 text-xs text-[var(--ds-fg-muted)] whitespace-nowrap px-1">
          <input
            autoFocus
            type="text"
            inputMode="numeric"
            value={typed}
            aria-label={t('pageJump', { total: totalPages })}
            aria-invalid={!valid}
            data-testid="page-number-input"
            onFocus={(e) => e.target.select()}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => setTyped(null)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return // Enter only settles the input method's text
              if (e.key === 'Escape') setTyped(null)
              if (e.key === 'Enter' && valid) {
                setTyped(null)
                if (page - 1 !== currentPageIndex) onPageChange(page - 1)
              }
            }}
            className="w-12 px-1 py-0.5 text-right rounded border border-[var(--ds-primary)] bg-[var(--ds-bg)] text-[var(--ds-fg)] aria-invalid:border-red-600"
          />
          / {totalPages}
        </span>
      )}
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
    </div>
  )
}

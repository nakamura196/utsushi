// Lines (baselines) panel for the genetic editor (docs/plans/genetic-baselines.md).
// Shows page-level font size, the list of baselines, membership editing, and
// per-line / per-word typeset size and horizontal position controls.

import { useState } from 'react'
import { useTranslations } from 'use-intl'
import { AlertTriangle, Minus } from 'lucide-react'
import { shapeBounds, type GeLine, type GePage, type GeSign } from '@/lib/ge-profile'
import {
  defaultTypesetFontSize,
  lineOfSign,
  signById,
  type LinePatch,
  type LineWordPatch,
  type ProposedLine,
} from '@/lib/ge-lines'

import { TOUCH_TARGET } from '@/lib/ge-touch'
const field =
  'w-full rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-2 py-1 text-sm disabled:opacity-60 disabled:cursor-not-allowed'
const smallButton =
  `px-2 py-0.5 text-xs rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${TOUCH_TARGET}`

function LineNumberInput({
  value,
  disabled,
  onChange,
}: {
  value: string
  disabled: boolean
  onChange: (n: string) => void
}) {
  const [typed, setTyped] = useState(value)
  if (typed.trim() !== value) setTyped(value)
  return (
    <input
      className={field}
      value={typed}
      disabled={disabled}
      onChange={(e) => {
        setTyped(e.target.value)
        onChange(e.target.value)
      }}
      data-testid="ge-line-n"
    />
  )
}

function NumberField({
  value,
  placeholder,
  disabled,
  testId,
  ariaLabel,
  onChange,
}: {
  value: number | undefined
  placeholder: string
  disabled: boolean
  testId: string
  ariaLabel?: string
  onChange: (n: number | null) => void
}) {
  const formatted = value === undefined ? '' : String(value)
  const [typed, setTyped] = useState(formatted)
  const parsed = typed.trim() === '' ? undefined : Number(typed.trim())
  const synced = (parsed === undefined && value === undefined) || (parsed !== undefined && Number.isFinite(parsed) && parsed === value)
  if (!synced && document.activeElement?.getAttribute('data-testid') !== testId) {
    setTyped(formatted)
  }
  return (
    <input
      type="number"
      min={4}
      max={500}
      step={1}
      className={field}
      value={typed}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      data-testid={testId}
      onChange={(e) => {
        const raw = e.target.value
        setTyped(raw)
        if (raw.trim() === '') {
          onChange(null)
        } else {
          const n = Number(raw)
          if (Number.isFinite(n) && n > 0) onChange(n)
        }
      }}
      onBlur={() => setTyped(formatted)}
    />
  )
}

export function LinesPanel({
  page,
  editable,
  selectedLineId,
  selectedSign,
  overlaps,
  proposedLines,
  onSelectLine,
  onSelectSign,
  onStartBaselineTool,
  lineToggleMode,
  onToggleLineMode,
  onProposeLines,
  onAcceptAllProposed,
  onAcceptProposed,
  onCancelProposed,
  onPageFontSize,
  onRenumber,
  onUpdateLine,
  onMoveLine,
  onDeleteLine,
  onAddWord,
  onRemoveWord,
  onMoveWord,
  onUpdateWord,
}: {
  page: GePage
  editable: boolean
  selectedLineId: string | null
  selectedSign: GeSign | null
  overlaps: ReadonlySet<string>
  proposedLines: ProposedLine[]
  onSelectLine: (id: string | null) => void
  onSelectSign: (id: string) => void
  onStartBaselineTool: () => void
  /** While on, a tap on a sign in the image adds it to / removes it from the selected line. */
  lineToggleMode: boolean
  onToggleLineMode: () => void
  onProposeLines: () => void
  onAcceptAllProposed: () => void
  onAcceptProposed: (index: number) => void
  onCancelProposed: () => void
  onPageFontSize: (size: number | null) => void
  onRenumber: () => void
  onUpdateLine: (lineId: string, patch: LinePatch) => void
  onMoveLine: (lineId: string, delta: -1 | 1) => void
  onDeleteLine: (lineId: string) => void
  onAddWord: (lineId: string, signId: string) => void
  onRemoveWord: (lineId: string, signId: string) => void
  onMoveWord: (lineId: string, signId: string, delta: -1 | 1) => void
  onUpdateWord: (lineId: string, signId: string, patch: LineWordPatch) => void
}) {
  const t = useTranslations('Genetic')
  const lines = page.lines ?? []
  const selectedIndex = selectedLineId ? lines.findIndex((l) => l.id === selectedLineId) : -1
  const selectedLine: GeLine | null = selectedIndex >= 0 ? lines[selectedIndex] : null
  const autoPageSize = defaultTypesetFontSize(page)
  const pageSize = page.typesetFontSize ?? autoPageSize

  const selectedSignLine = selectedSign ? lineOfSign(page, selectedSign.id) : undefined
  const selectedWordEntry = selectedLine && selectedSign ? selectedLine.words.find((w) => w.signId === selectedSign.id) : undefined

  return (
    <div className="flex-1 min-h-0 flex flex-col" data-testid="ge-lines-panel">
      <div className="p-2 border-b border-[var(--ds-border)] flex flex-col gap-2">
        <div className="flex items-center gap-1.5 px-1">
          <h2 className="text-sm font-bold flex-1 truncate">{t('lines')}</h2>
          {editable && (
            <button
              type="button"
              className={smallButton}
              onClick={onProposeLines}
              data-testid="ge-lines-propose"
            >
              {t('proposeLines')}
            </button>
          )}
          {editable && lines.length > 1 && (
            <button
              type="button"
              className={smallButton}
              onClick={onRenumber}
              data-testid="ge-lines-renumber"
            >
              {t('renumberLines')}
            </button>
          )}
        </div>

        {proposedLines.length > 0 && (
          <div
            className="mx-1 p-2 rounded border border-amber-400 bg-amber-50/80 dark:bg-amber-950/40 flex flex-col gap-1.5 text-xs"
            data-testid="ge-proposed-panel"
          >
            <p className="font-medium text-amber-900 dark:text-amber-200">{t('proposedBanner', { count: proposedLines.length })}</p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className={`px-2 py-0.5 rounded bg-amber-600 text-white hover:bg-amber-700 cursor-pointer ${TOUCH_TARGET}`}
                onClick={onAcceptAllProposed}
                data-testid="ge-proposed-accept-all"
              >
                {t('acceptAllProposed')}
              </button>
              <button
                type="button"
                className={smallButton}
                onClick={onCancelProposed}
                data-testid="ge-proposed-cancel"
              >
                {t('cancelProposed')}
              </button>
            </div>
            <ul className="max-h-32 overflow-y-auto flex flex-col gap-1">
              {proposedLines.map((prop, idx) => (
                <li key={idx} className="flex items-center gap-1.5">
                  <span className="flex-1 truncate text-[var(--ds-fg)]">
                    #{idx + 1} ({t('lineWordsCount', { count: prop.wordSignIds.length })})
                  </span>
                  <button
                    type="button"
                    className={smallButton}
                    onClick={() => onAcceptProposed(idx)}
                    data-testid={`ge-proposed-accept-${idx}`}
                  >
                    {t('acceptProposed')}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {lines.length > 0 && (
          <label className="flex items-center justify-between gap-2 px-1 text-xs">
            <span className="text-[var(--ds-fg-muted)] shrink-0">{t('pageFontSize')}</span>
            <div className="w-40">
              <NumberField
                value={page.typesetFontSize}
                placeholder={t('pageFontSizePlaceholder', { size: autoPageSize })}
                disabled={!editable}
                testId="ge-page-font-size"
                onChange={onPageFontSize}
              />
            </div>
          </label>
        )}

        {lines.length === 0 ? (
          <div className="m-1 p-4 rounded-lg border border-dashed border-[var(--ds-border)] bg-[var(--ds-surface)] flex flex-col items-start gap-2 text-sm">
            <Minus aria-hidden className="w-6 h-6 text-[var(--ds-primary)]" />
            <p className="font-medium">{t('noLines')}</p>
            {editable && (
              <>
                <p className="text-[var(--ds-fg-muted)] text-xs">{t('noLinesHelp')}</p>
                <button
                  type="button"
                  className={`px-3 py-1.5 text-sm rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)] cursor-pointer ${TOUCH_TARGET}`}
                  onClick={onStartBaselineTool}
                  data-testid="ge-lines-start-draw"
                >
                  {t('drawBaseline')}
                </button>
              </>
            )}
          </div>
        ) : (
          <ul className="text-sm max-h-48 overflow-y-auto" data-testid="ge-lines-list">
            {lines.map((ln) => {
              const hasOverlap = ln.words.some((w) => overlaps.has(w.signId))
              const active = ln.id === selectedLineId
              return (
                <li
                  key={ln.id}
                  className={`flex items-center gap-2 px-2 py-1 rounded border-l-2 ${
                    active
                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 font-medium'
                      : 'border-transparent hover:bg-[var(--ds-surface)]/60'
                  }`}
                  data-testid="ge-line-row"
                  data-line={ln.id}
                >
                  <button
                    type="button"
                    className={`flex-1 text-left truncate cursor-pointer flex items-center gap-2 ${TOUCH_TARGET}`}
                    onClick={() => onSelectLine(ln.id)}
                  >
                    <span className="inline-flex items-center justify-center min-w-[1.5rem] px-1 py-0.5 text-xs rounded bg-teal-100 text-teal-900 dark:bg-teal-900 dark:text-teal-100 tabular-nums">
                      {ln.n || '—'}
                    </span>
                    <span className="truncate">{t('lineLabel', { n: ln.n || '—' })}</span>
                    {hasOverlap && (
                      <span
                        className="inline-flex items-center gap-0.5 text-xs text-red-700 dark:text-red-400"
                        data-testid="ge-line-overlap-badge"
                      >
                        <AlertTriangle aria-hidden className="w-3.5 h-3.5" />
                        {t('overlapBadge')}
                      </span>
                    )}
                  </button>
                  <span className="text-xs text-[var(--ds-fg-muted)] tabular-nums shrink-0">
                    {t('lineWordsCount', { count: ln.words.length })}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {selectedLine && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3 text-sm" data-testid="ge-line-editor">
          <div className="flex items-center gap-1.5">
            <h3 className="font-bold flex-1 min-w-0 truncate text-xs">{t('editLine', { n: selectedLine.n || '—' })}</h3>
            <button
              type="button"
              className={smallButton}
              disabled={!editable || selectedIndex === 0}
              onClick={() => onMoveLine(selectedLine.id, -1)}
              data-testid="ge-line-up"
            >
              {t('moveUp')}
            </button>
            <button
              type="button"
              className={smallButton}
              disabled={!editable || selectedIndex === lines.length - 1}
              onClick={() => onMoveLine(selectedLine.id, 1)}
              data-testid="ge-line-down"
            >
              {t('moveDown')}
            </button>
            <button
              type="button"
              className={`${smallButton} text-red-700 dark:text-red-400`}
              disabled={!editable}
              title={t('deleteLineHint')}
              onClick={() => onDeleteLine(selectedLine.id)}
              data-testid="ge-line-delete"
            >
              {t('deleteLine')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-[var(--ds-fg-muted)]">{t('lineNumber')}</span>
              <LineNumberInput
                key={`line-n-${selectedLine.id}`}
                value={selectedLine.n}
                disabled={!editable}
                onChange={(n) => onUpdateLine(selectedLine.id, { n })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-[var(--ds-fg-muted)]">{t('lineFontSize')}</span>
              <NumberField
                key={`line-fs-${selectedLine.id}`}
                value={selectedLine.fontSize}
                placeholder={t('inheritPageSize', { size: pageSize })}
                disabled={!editable}
                testId="ge-line-font-size"
                onChange={(n) => onUpdateLine(selectedLine.id, { fontSize: n })}
              />
            </label>
          </div>

          {editable && selectedSign && !selectedSign.isLabel && (!selectedSignLine || selectedSignLine.id === selectedLine.id) && (
            <div>
              {selectedSignLine?.id === selectedLine.id ? (
                <button
                  type="button"
                  className={smallButton}
                  onClick={() => onRemoveWord(selectedLine.id, selectedSign.id)}
                  data-testid="ge-line-remove-selected"
                >
                  {t('removeSelectedFromLine', { text: selectedSign.text || t('noText') })}
                </button>
              ) : (
                <button
                  type="button"
                  className={`px-2.5 py-1 text-xs rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)] cursor-pointer ${TOUCH_TARGET}`}
                  onClick={() => onAddWord(selectedLine.id, selectedSign.id)}
                  data-testid="ge-line-add-selected"
                >
                  {t('addSelectedToLine', { text: selectedSign.text || t('noText') })}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--ds-fg-muted)]">{t('lineWords')}</span>
            {selectedLine.words.length === 0 ? (
              <p className="text-xs text-[var(--ds-fg-muted)]">{t('noWordsInLine')}</p>
            ) : (
              <ol className="flex flex-col gap-1" data-testid="ge-line-words">
                {selectedLine.words.map((w, idx) => {
                  const s = signById(page, w.signId)
                  const isSelected = selectedSign?.id === w.signId
                  const isOverlap = overlaps.has(w.signId)
                  return (
                    <li
                      key={w.signId}
                      className={`flex items-center gap-1 px-1.5 py-1 rounded border text-xs ${
                        isSelected
                          ? 'border-[var(--ds-primary)] bg-[var(--ds-surface)]'
                          : isOverlap
                            ? 'border-red-400 bg-red-50/60 dark:bg-red-950/30'
                            : 'border-[var(--ds-border)]'
                      }`}
                      data-word={w.signId}
                    >
                      <button
                        type="button"
                        className={`flex-1 text-left truncate cursor-pointer flex items-center gap-1.5 ${TOUCH_TARGET}`}
                        onClick={() => onSelectSign(w.signId)}
                      >
                        <span className="opacity-60 tabular-nums">{idx + 1}.</span>
                        <span className="truncate font-medium">{s?.text || t('noText')}</span>
                        {isOverlap && (
                          <AlertTriangle
                            aria-label={t('overlapBadge')}
                            className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0"
                            data-testid="ge-word-overlap"
                          />
                        )}
                      </button>
                      {editable && (
                        <>
                          <button
                            type="button"
                            className={smallButton}
                            disabled={idx === 0}
                            title={t('moveLeft')}
                            onClick={() => onMoveWord(selectedLine.id, w.signId, -1)}
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            className={smallButton}
                            disabled={idx === selectedLine.words.length - 1}
                            title={t('moveRight')}
                            onClick={() => onMoveWord(selectedLine.id, w.signId, 1)}
                          >
                            →
                          </button>
                          <button
                            type="button"
                            className={`${smallButton} text-red-700 dark:text-red-400`}
                            title={t('removeFromLine')}
                            onClick={() => onRemoveWord(selectedLine.id, w.signId)}
                          >
                            ×
                          </button>
                        </>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
          </div>

          {selectedWordEntry && selectedSign && (
            <div className="p-2 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)]/50 flex flex-col gap-2" data-testid="ge-word-typeset-editor">
              <h4 className="text-xs font-bold">{t('wordTypesetSettings')}</h4>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-[var(--ds-fg-muted)]">{t('wordFontSize')}</span>
                <NumberField
                  key={`word-fs-${selectedLine.id}-${selectedSign.id}`}
                  value={selectedWordEntry.fontSize}
                  placeholder={t('inheritLineSize', { size: selectedLine.fontSize ?? pageSize })}
                  disabled={!editable}
                  testId="ge-word-font-size"
                  onChange={(n) => onUpdateWord(selectedLine.id, selectedSign.id, { fontSize: n })}
                />
              </label>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--ds-fg-muted)] tabular-nums" data-testid="ge-word-x">
                  {selectedWordEntry.ulx !== undefined
                    ? t('wordPositionX', { x: selectedWordEntry.ulx })
                    : t('wordPositionAuto', { x: Math.round(shapeBounds(selectedSign.shape).x) })}
                </span>
                {editable && selectedWordEntry.ulx !== undefined && (
                  <button
                    type="button"
                    className={smallButton}
                    onClick={() => onUpdateWord(selectedLine.id, selectedSign.id, { ulx: null })}
                    data-testid="ge-word-reset-x"
                  >
                    {t('resetWordPosition')}
                  </button>
                )}
              </div>
            </div>
          )}

          {editable && (
            <button
              type="button"
              aria-pressed={lineToggleMode}
              title={t('lineToggleModeHelp')}
              className={`self-start px-2.5 py-1 text-xs rounded border cursor-pointer ${TOUCH_TARGET} ${
                lineToggleMode
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'border-[var(--ds-border)] hover:bg-[var(--ds-surface)]'
              }`}
              onClick={onToggleLineMode}
              data-testid="ge-line-toggle-mode"
            >
              {t('lineToggleMode')}
            </button>
          )}
          {editable && <p className="text-xs text-[var(--ds-fg-muted)]">{lineToggleMode ? t('lineToggleModeHelp') : t('lineShiftHint')}</p>}
        </div>
      )}
    </div>
  )
}

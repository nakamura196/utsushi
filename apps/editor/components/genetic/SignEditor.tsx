// The picked sign's text, tags, notes and place in the layer (Stage 3b); delete (Stage 3c);
// the layer it belongs to (Stage 3d).
// The parent gives it `key={sign.id}`, so the tag field's typed text starts
// afresh for each sign.

import { useEffect, useState, type RefObject } from 'react'
import { useTranslations } from 'use-intl'
import { Crosshair } from 'lucide-react'
import type { GeLayer, GeSign } from '@/lib/ge-profile'
import { parseTags, type SignPatch } from '@/lib/ge-edit'

import { TOUCH_TARGET } from '@/lib/ge-touch'
const field =
  'w-full rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-2 py-1 text-sm disabled:opacity-60 disabled:cursor-not-allowed'
const smallButton =
  `px-2 py-0.5 text-xs rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${TOUCH_TARGET}`

export function SignEditor({
  sign,
  index,
  count,
  disabled,
  onChange,
  onMove,
  onMoveToIndex,
  onFocus,
  onDelete,
  layers,
  layerId,
  onMoveToLayer,
  height,
  rootRef,
}: {
  sign: GeSign
  /** 0-based place in its layer. */
  index: number
  count: number
  disabled: boolean
  onChange: (patch: SignPatch) => void
  onMove: (delta: -1 | 1) => void
  /** Move the sign directly to a 0-based index in its layer. */
  onMoveToIndex?: (targetIndex: number) => void
  /** Center the image viewer on this sign. */
  onFocus?: () => void
  /** Remove the sign (and its notes). It can be undone. */
  onDelete: () => void
  /** The page's layers, for moving the sign to another one. */
  layers: GeLayer[]
  layerId: string
  /** Move the sign to the end of another layer. */
  onMoveToLayer: (layerId: string) => void
  /** A height the user chose by dragging the bar above (CSS pixels); null keeps the default. */
  height?: number | null
  rootRef?: RefObject<HTMLFormElement | null>
}) {
  const t = useTranslations('Genetic')
  // Kept as typed (with its spaces); the sign gets the parsed list.
  const [tagText, setTagText] = useState(sign.tags.join(' '))
  const [jumpInput, setJumpInput] = useState(String(index + 1))
  useEffect(() => {
    setJumpInput(String(index + 1))
  }, [index])
  // The tags changed from outside (e.g. "Discard changes"): show them instead of the old typing.
  if (parseTags(tagText).join(' ') !== sign.tags.join(' ')) setTagText(sign.tags.join(' '))

  const commitJump = () => {
    if (!onMoveToIndex || disabled) return
    const parsed = Number.parseInt(jumpInput.trim(), 10)
    if (!Number.isFinite(parsed)) {
      setJumpInput(String(index + 1))
      return
    }
    const clamped = Math.max(1, Math.min(count, parsed))
    setJumpInput(String(clamped))
    if (clamped - 1 !== index) onMoveToIndex(clamped - 1)
  }

  return (
    <form
      ref={rootRef}
      className={`p-3 border-t border-[var(--ds-border)] flex flex-col gap-2 text-sm shrink-0 overflow-y-auto ${height == null ? 'max-h-[44%]' : ''}`}
      style={height == null ? undefined : { height }}
      data-testid="ge-sign-editor"
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="font-bold flex-1 min-w-0 truncate">{t('editSign', { n: index + 1 })}</h3>
        {onFocus && (
          <button
            type="button"
            className={smallButton}
            title={t('focusSign')}
            aria-label={t('focusSign')}
            onClick={onFocus}
            data-testid="ge-sign-focus"
          >
            <Crosshair aria-hidden className="w-3.5 h-3.5" />
          </button>
        )}
        <button type="button" className={smallButton} disabled={disabled || index === 0} onClick={() => onMove(-1)}>
          {t('moveUp')}
        </button>
        <button type="button" className={smallButton} disabled={disabled || index === count - 1} onClick={() => onMove(1)}>
          {t('moveDown')}
        </button>
        <button
          type="button"
          className={`${smallButton} text-red-700 dark:text-red-400`}
          disabled={disabled}
          title={t('deleteSignShortcut')}
          onClick={onDelete}
          data-testid="ge-sign-delete"
        >
          {t('deleteSign')}
        </button>
      </div>
      {onMoveToIndex && count > 1 && !disabled && (
        <div className="flex items-center gap-1.5 text-xs">
          <label className="text-[var(--ds-fg-muted)] shrink-0" htmlFor="ge-sign-jump-input">
            {t('moveToIndex')}
          </label>
          <input
            id="ge-sign-jump-input"
            type="number"
            min={1}
            max={count}
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitJump()
              }
            }}
            className="w-16 rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-1.5 py-0.5 text-xs tabular-nums"
            data-testid="ge-sign-jump-input"
          />
          <button
            type="button"
            className={smallButton}
            onClick={commitJump}
            data-testid="ge-sign-jump-apply"
          >
            {t('batchMove')}
          </button>
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-xs text-[var(--ds-fg-muted)]">{t('signLayer')}</span>
        <select
          className={field}
          value={layerId}
          disabled={disabled || layers.length < 2}
          title={t('signLayerHint')}
          onChange={(e) => onMoveToLayer(e.target.value)}
          data-testid="ge-sign-layer"
        >
          {layers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name || l.id}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-[var(--ds-fg-muted)]">{t('text')}</span>
        <textarea
          className={`${field} min-h-[3.5rem]`}
          rows={2}
          value={sign.text}
          disabled={disabled}
          onChange={(e) => onChange({ text: e.target.value })}
          data-testid="ge-sign-text"
        />
      </label>

      <label className="flex items-start gap-2 text-xs" title={t('signIsLabelHint')}>
        <input
          type="checkbox"
          className="mt-0.5"
          checked={Boolean(sign.isLabel)}
          disabled={disabled}
          onChange={(e) => onChange({ isLabel: e.target.checked })}
          data-testid="ge-sign-is-label"
        />
        <span>{t('signIsLabel')}</span>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-[var(--ds-fg-muted)]">{t('tags')}</span>
        <input
          className={field}
          value={tagText}
          disabled={disabled}
          placeholder={t('tagsPlaceholder')}
          onChange={(e) => {
            setTagText(e.target.value)
            onChange({ tags: parseTags(e.target.value) })
          }}
          data-testid="ge-sign-tags"
        />
      </label>

      <fieldset className="flex flex-col gap-1">
        <legend className="text-xs text-[var(--ds-fg-muted)] mb-1">{t('notes')}</legend>
        {sign.notes.map((note, k) => (
          <div key={k} className="flex gap-1 items-start">
            <textarea
              className={field}
              rows={2}
              value={note}
              disabled={disabled}
              aria-label={t('noteN', { n: k + 1 })}
              onChange={(e) => onChange({ notes: sign.notes.map((n, i) => (i === k ? e.target.value : n)) })}
            />
            <button
              type="button"
              className={smallButton}
              disabled={disabled}
              onClick={() => onChange({ notes: sign.notes.filter((_, i) => i !== k) })}
            >
              {t('removeNote')}
            </button>
          </div>
        ))}
        <div>
          <button type="button" className={smallButton} disabled={disabled} onClick={() => onChange({ notes: [...sign.notes, ''] })}>
            {t('addNote')}
          </button>
        </div>
      </fieldset>
    </form>
  )
}

// The picked sign's text, tags, notes and place in the layer (Stage 3b); delete (Stage 3c);
// the layer it belongs to (Stage 3d).
// The parent gives it `key={sign.id}`, so the tag field's typed text starts
// afresh for each sign.

import { useState } from 'react'
import { useTranslations } from 'use-intl'
import type { GeLayer, GeSign } from '@/lib/ge-profile'
import { parseTags, type SignPatch } from '@/lib/ge-edit'

const field =
  'w-full rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-2 py-1 text-sm disabled:opacity-60 disabled:cursor-not-allowed'
const smallButton =
  'px-2 py-0.5 text-xs rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'

export function SignEditor({
  sign,
  index,
  count,
  disabled,
  onChange,
  onMove,
  onDelete,
  layers,
  layerId,
  onMoveToLayer,
}: {
  sign: GeSign
  /** 0-based place in its layer. */
  index: number
  count: number
  disabled: boolean
  onChange: (patch: SignPatch) => void
  onMove: (delta: -1 | 1) => void
  /** Remove the sign (and its notes). It can be undone. */
  onDelete: () => void
  /** The page's layers, for moving the sign to another one. */
  layers: GeLayer[]
  layerId: string
  /** Move the sign to the end of another layer. */
  onMoveToLayer: (layerId: string) => void
}) {
  const t = useTranslations('Genetic')
  // Kept as typed (with its spaces); the sign gets the parsed list.
  const [tagText, setTagText] = useState(sign.tags.join(' '))
  // The tags changed from outside (e.g. "Discard changes"): show them instead of the old typing.
  if (parseTags(tagText).join(' ') !== sign.tags.join(' ')) setTagText(sign.tags.join(' '))

  return (
    <form
      className="p-3 border-t border-[var(--ds-border)] flex flex-col gap-2 text-sm shrink-0 max-h-[44%] overflow-y-auto"
      data-testid="ge-sign-editor"
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="flex items-center gap-2">
        <h3 className="font-bold flex-1 min-w-0 truncate">{t('editSign', { n: index + 1 })}</h3>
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

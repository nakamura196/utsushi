// The active layer's name, colour, place in the order of writing stages, and
// whether it is in the layer list (Stage 3d). The parent gives it
// `key={layer.id}`, so the typed text starts afresh for each layer.

import { useState } from 'react'
import { useTranslations } from 'use-intl'
import type { GeLayer } from '@/lib/ge-profile'
import type { LayerPatch } from '@/lib/ge-edit'

import { TOUCH_TARGET } from '@/lib/ge-touch'
const field =
  'w-full rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-2 py-1 text-sm disabled:opacity-60 disabled:cursor-not-allowed'
const smallButton =
  `px-2 py-0.5 text-xs rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${TOUCH_TARGET}`

/** `#rrggbb` for a CSS colour, for the colour picker; null if the browser cannot read it. */
function toHex(color: string | undefined): string | null {
  if (!color) return null
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(color)) return `#${[...color.slice(1)].map((c) => c + c).join('')}`.toLowerCase()
  try {
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#000000'
    ctx.fillStyle = color
    const v = String(ctx.fillStyle)
    return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null
  } catch {
    return null
  }
}

const isCssColor = (c: string) => !c || typeof CSS === 'undefined' || !CSS.supports || CSS.supports('color', c)

/**
 * Text typed into a field, kept with its spaces while typing (the layer gets the
 * trimmed value); replaced when the layer's value changes from outside (undo).
 */
function useTyped(value: string): [string, (s: string) => void] {
  const [typed, setTyped] = useState(value)
  if (typed.trim() !== value) setTyped(value)
  return [typed, setTyped]
}

export function LayerEditor({
  layer,
  index,
  count,
  disabled,
  deleteBlock,
  onChange,
  onMove,
  onDelete,
}: {
  layer: GeLayer
  /** 0-based place in the order of layers (= writing stages). */
  index: number
  count: number
  disabled: boolean
  /** Why the layer cannot be deleted, or null. */
  deleteBlock: 'signs' | 'referenced' | null
  onChange: (patch: LayerPatch) => void
  onMove: (delta: -1 | 1) => void
  onDelete: () => void
}) {
  const t = useTranslations('Genetic')
  const [name, setName] = useTyped(layer.name)
  const [color, setColor] = useTyped(layer.color ?? '')
  const hex = toHex(layer.color)

  return (
    <form
      className="mt-2 mx-2 p-2 rounded border border-[var(--ds-border)] flex flex-col gap-2 text-sm"
      data-testid="ge-layer-editor"
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="flex items-center gap-2">
        <h3 className="font-bold flex-1 min-w-0 truncate text-xs">{t('editLayer', { n: index + 1 })}</h3>
        <button type="button" className={smallButton} disabled={disabled || index === 0} onClick={() => onMove(-1)} data-testid="ge-layer-up">
          {t('moveUp')}
        </button>
        <button
          type="button"
          className={smallButton}
          disabled={disabled || index === count - 1}
          onClick={() => onMove(1)}
          data-testid="ge-layer-down"
        >
          {t('moveDown')}
        </button>
        <button
          type="button"
          className={`${smallButton} text-red-700 dark:text-red-400`}
          disabled={disabled || deleteBlock !== null}
          title={deleteBlock ? t(`deleteLayerBlocked.${deleteBlock}`) : t('deleteLayerHint')}
          onClick={onDelete}
          data-testid="ge-layer-delete"
        >
          {t('deleteLayer')}
        </button>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-[var(--ds-fg-muted)]">{t('layerName')}</span>
        <input
          className={field}
          value={name}
          disabled={disabled}
          onChange={(e) => {
            setName(e.target.value)
            onChange({ name: e.target.value })
          }}
          data-testid="ge-layer-name"
        />
      </label>

      <div className="flex flex-col gap-1">
        <span className="text-xs text-[var(--ds-fg-muted)]">{t('layerColor')}</span>
        <div className="flex gap-2 items-center">
          <input
            type="color"
            className="h-7 w-10 shrink-0 cursor-pointer disabled:cursor-not-allowed"
            value={hex ?? '#888888'}
            disabled={disabled}
            aria-label={t('layerColorPick')}
            onChange={(e) => {
              setColor(e.target.value)
              onChange({ color: e.target.value })
            }}
            data-testid="ge-layer-color-pick"
          />
          <input
            className={field}
            value={color}
            disabled={disabled}
            placeholder={t('layerColorPlaceholder')}
            aria-label={t('layerColorText')}
            onChange={(e) => {
              setColor(e.target.value)
              onChange({ color: e.target.value })
            }}
            data-testid="ge-layer-color"
          />
        </div>
        {!isCssColor(color.trim()) && <span className="text-xs text-amber-700 dark:text-amber-400">{t('layerColorInvalid')}</span>}
      </div>

      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={!layer.unlisted}
          disabled={disabled}
          onChange={(e) => onChange({ unlisted: !e.target.checked })}
          data-testid="ge-layer-listed"
        />
        {t('layerListed')}
      </label>
      <p className="text-xs text-[var(--ds-fg-muted)]">{t('layerOrderHint')}</p>
    </form>
  )
}

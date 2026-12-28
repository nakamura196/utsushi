import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'
import type { TEILine, TEIZone } from '@/types/tei'
import { ComboboxInput } from '@/components/ui/ComboboxInput'
import { splitTypePair, typeProblem, type LineType } from '@/lib/line-types'

interface LineMetaFormProps {
  line: TEILine
  /** The types the document lists in its header; empty when it has no list. */
  lineTypes: readonly LineType[]
  /** Values in use, offered besides the listed ones. */
  availableTypes: string[]
  availableSubtypes: string[]
  zones: TEIZone[]
  unassignedZoneIds?: Set<string>
  /** Put the cursor in the type field (opened by hand, not for a line just added). */
  focus: boolean
  onSubmit: (line: TEILine) => void
  onClose: () => void
}

const inputClass =
  'w-full p-1 text-sm border border-[var(--ds-border)] rounded bg-[var(--ds-bg)] text-[var(--ds-fg)] touch-manipulation'

/** Type, subtype and zone of a line, edited in place. Leaving it or Enter keeps the
 *  change as one undo step, Escape drops it. A value that the document does not list
 *  keeps the form open until it is corrected or accepted. */
export function LineMetaForm({
  line,
  lineTypes,
  availableTypes,
  availableSubtypes,
  zones,
  unassignedZoneIds,
  focus,
  onSubmit,
  onClose,
}: LineMetaFormProps) {
  const t = useTranslations('Editor')
  const [type, setType] = useState(line.type)
  const [subtype, setSubtype] = useState(line.subtype ?? '')
  const [corresp, setCorresp] = useState(line.corresp)
  const [warned, setWarned] = useState(false)
  const formRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (focus) formRef.current?.querySelector('input')?.focus()
  }, [focus])

  const listed = lineTypes.find((x) => x.type === type)
  const problem = typeProblem(lineTypes, type.trim(), subtype.trim() || undefined)
  const typeChanged = type.trim() !== line.type || subtype.trim() !== (line.subtype ?? '')
  const changed = typeChanged || corresp !== line.corresp

  const finish = (accept = false) => {
    // An unlisted value that was already in the file is left alone.
    if (typeChanged && (!type.trim() || (problem && !accept))) {
      setWarned(true)
      return
    }
    if (changed) onSubmit({ ...line, type: type.trim(), subtype: subtype.trim() || undefined, corresp })
    onClose()
  }

  const changeType = (value: string) => {
    const pair = splitTypePair(value)
    setType(pair ? pair.type : value)
    if (pair) return setSubtype(pair.subtype)
    // The old subtype seldom fits another type; keep it only when the list says it does.
    const next = lineTypes.find((x) => x.type === value)
    if (next && !next.subtypes.some((s) => s.subtype === subtype)) setSubtype('')
  }
  const changeSubtype = (value: string) => {
    const pair = splitTypePair(value)
    if (pair) setType(pair.type)
    setSubtype(pair ? pair.subtype : value)
  }

  return (
    <div
      ref={formRef}
      data-testid="line-meta-form"
      data-unsaved-text={changed || undefined} // read by lib/use-leave-guard.ts
      className="mt-1 flex flex-col gap-1.5"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) finish()
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') {
          e.preventDefault()
          finish()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          onClose()
        }
      }}
    >
      <div className="flex flex-wrap items-end gap-1.5">
        <label className="flex-1 min-w-24 text-xs text-[var(--ds-fg-muted)]">
          {t('type')}
          <ComboboxInput
            value={type}
            onChange={changeType}
            options={availableTypes}
            describe={(v) => lineTypes.find((x) => x.type === v)?.label}
            className={inputClass}
          />
        </label>
        <label className="flex-1 min-w-24 text-xs text-[var(--ds-fg-muted)]">
          {t('subtype')}
          <ComboboxInput
            value={subtype}
            onChange={changeSubtype}
            options={listed ? listed.subtypes.map((s) => s.subtype) : availableSubtypes}
            describe={(v) => listed?.subtypes.find((s) => s.subtype === v)?.label}
            className={inputClass}
          />
        </label>
        <label className="text-xs text-[var(--ds-fg-muted)]">
          {t('zone')}
          <select value={corresp} onChange={(e) => setCorresp(e.target.value)} className={inputClass}>
            <option value="">{t('none')}</option>
            {zones.map((zone, i) => (
              <option key={zone.id} value={`#${zone.id}`}>
                #{i + 1}
                {unassignedZoneIds?.has(zone.id) ? `（${t('zoneUnassigned')}）` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {warned && typeChanged && (!type.trim() || problem) && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-red-700 dark:text-red-300">
          <span>{!type.trim() ? t('typeEmpty') : problem === 'type' ? t('typeUnlisted', { type }) : t('subtypeUnlisted', { type, subtype })}</span>
          {type.trim() && (
            <button type="button" onClick={() => finish(true)} className="underline cursor-pointer" data-testid="line-meta-accept">
              {t('typeAccept')}
            </button>
          )}
          <button type="button" onClick={onClose} className="underline cursor-pointer">
            {t('typeRevert')}
          </button>
        </div>
      )}
    </div>
  )
}

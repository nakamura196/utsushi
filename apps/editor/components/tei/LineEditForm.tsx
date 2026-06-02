'use client'

import { TEILine, TEIZone } from '@/types/tei'
import { ComboboxInput } from '@/components/ui/ComboboxInput'
import { useTranslations } from 'next-intl'

interface LineEditFormProps {
  line: TEILine
  lineIndex: number
  availableTypes: string[]
  availableSubtypes: string[]
  zones: TEIZone[]
  /** Zone ids not linked to any line — marked "(unassigned)" in the picker. */
  unassignedZoneIds?: Set<string>
  onUpdateLine: (lineIndex: number, updatedLine: TEILine) => void
  onDeleteLine: (line: TEILine) => void
  onClose?: () => void
  onClick?: (e: React.MouseEvent) => void
}

export function LineEditForm({
  line,
  lineIndex,
  availableTypes,
  availableSubtypes,
  zones,
  unassignedZoneIds,
  onUpdateLine,
  onDeleteLine,
  onClose,
  onClick
}: LineEditFormProps) {
  const t = useTranslations('Editor')
  return (
    <div 
      className="mt-3 p-3 lg:p-3 bg-[var(--ds-surface)] rounded border border-[var(--ds-border)]"
      onClick={onClick}
    >
      <p className="text-xs text-[var(--ds-fg-muted)] mb-3">{t('editProperties')}</p>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div>
          <label htmlFor={`line-type-${lineIndex}`} className="block text-xs font-medium mb-2 dark:text-[var(--ds-fg)]">{t('type')}</label>
          <ComboboxInput
            id={`line-type-${lineIndex}`}
            value={line.type}
            onChange={(newValue) => {
              const updatedLine = { ...line, type: newValue }
              onUpdateLine(lineIndex, updatedLine)
            }}
            options={availableTypes}
            className="w-full p-2 lg:p-1 text-sm border rounded dark:bg-[var(--ds-surface-2)] dark:border-[var(--ds-border)] dark:text-white touch-manipulation"
            placeholder="e.g. line, heading, paragraph"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
        
        <div>
          <label htmlFor={`line-subtype-${lineIndex}`} className="block text-xs font-medium mb-2 dark:text-[var(--ds-fg)]">{t('subtype')}</label>
          <ComboboxInput
            id={`line-subtype-${lineIndex}`}
            value={line.subtype || ''}
            onChange={(newValue) => {
              const updatedLine = { ...line, subtype: newValue || undefined }
              onUpdateLine(lineIndex, updatedLine)
            }}
            options={availableSubtypes}
            className="w-full p-2 lg:p-1 text-sm border rounded dark:bg-[var(--ds-surface-2)] dark:border-[var(--ds-border)] dark:text-white touch-manipulation"
            placeholder={t('optional')}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
        
        <div>
          <label htmlFor={`line-zone-${lineIndex}`} className="block text-xs font-medium mb-2 dark:text-[var(--ds-fg)]">{t('zone')}</label>
          <select
            id={`line-zone-${lineIndex}`}
            value={line.corresp}
            onChange={(e) => {
              e.stopPropagation()
              const updatedLine = { ...line, corresp: e.target.value }
              onUpdateLine(lineIndex, updatedLine)
            }}
            className="w-full p-2 lg:p-1 text-sm border rounded dark:bg-[var(--ds-surface-2)] dark:border-[var(--ds-border)] dark:text-white touch-manipulation"
            onClick={(e) => e.stopPropagation()}
          >
            <option value="">{t('none')}</option>
            {zones.map((zone, idx) => (
              <option key={zone.id} value={`#${zone.id}`}>
                #{idx + 1}
                {unassignedZoneIds?.has(zone.id) ? `（${t('zoneUnassigned')}）` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-4 pt-3 border-t dark:border-[var(--ds-border)] flex justify-between">
        <button
          onClick={(e) => {
            e.stopPropagation()
            onDeleteLine(line)
          }}
          className="px-3 py-2 text-sm text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 touch-manipulation"
        >
          {t('deleteLine')}
        </button>
        {onClose && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              onClose()
            }}
            className="px-3 py-2 text-sm text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:text-[var(--ds-fg-muted)] dark:hover:text-[var(--ds-fg)] touch-manipulation"
          >
            {t('close')}
          </button>
        )}
      </div>
    </div>
  )
}
'use client'

import { useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Loader2, ScanText } from 'lucide-react'
import { TEILine, TEIZone } from '@/types/tei'
import { LineEditForm } from './LineEditForm'
import { LineInsertButton } from './LineInsertButton'
import { useTranslations } from 'use-intl'

interface DraggableLineItemProps {
  line: TEILine
  index: number
  lineKey: string
  selectedLineId: string | null
  expandedLineId: string | null
  availableTypes: string[]
  availableSubtypes: string[]
  zones: TEIZone[] | undefined
  /** Zone ids not linked to any line — shown as "(unassigned)" in the picker. */
  unassignedZoneIds?: Set<string>
  onLineClick: (line: TEILine) => void
  onUpdateLineField: (lineIndex: number, updatedLine: TEILine) => void
  onDeleteLine: (line: TEILine) => void
  onInsertLine: (position: number) => void
  setExpandedLineId: (id: string | null) => void
  showInsertButtons: boolean
  onLineHover?: (corresp: string | null) => void
  /** Re-run OCR on this line's linked zone (fills the line text). */
  onRunLineOcr?: (line: TEILine) => void
  /** Zone id currently being OCR'd (spinner + disabled state). */
  ocrBusyZoneId?: string | null
  /** Tailwind font-size class for the line text, e.g. "text-base". */
  textSizeClass: string
  /** Narrow line spacing: less padding, details beside the text (more lines per screen). */
  compact?: boolean
}

export function DraggableLineItem({
  line,
  index,
  lineKey,
  selectedLineId,
  expandedLineId,
  availableTypes,
  availableSubtypes,
  zones,
  unassignedZoneIds,
  onLineClick,
  onUpdateLineField,
  onDeleteLine,
  onInsertLine,
  setExpandedLineId,
  showInsertButtons,
  onLineHover,
  onRunLineOcr,
  ocrBusyZoneId,
  textSizeClass,
  compact = false,
}: DraggableLineItemProps) {
  const t = useTranslations('Editor')

  // The zone this line is linked to (if any) — enables per-line OCR re-run.
  const linkedZoneId = line.corresp ? line.corresp.replace('#', '') : ''
  const hasZone = !!linkedZoneId && !!zones?.some((z) => z.id === linkedZoneId)
  const ocrBusy = !!linkedZoneId && ocrBusyZoneId === linkedZoneId

  // Inline text editing: double-click the line to edit it in place.
  const [isEditing, setIsEditing] = useState(false)
  const [draft, setDraft] = useState(line.text)

  const startEdit = () => {
    setDraft(line.text)
    setIsEditing(true)
  }
  const commitEdit = () => {
    setIsEditing(false)
    if (draft !== line.text) {
      onUpdateLineField(index, { ...line, text: draft })
    }
  }
  const handleEditKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      commitEdit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setIsEditing(false) // discard the draft
    }
  }

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: lineKey })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition: transition || 'transform 200ms ease',
    opacity: isDragging ? 0.3 : 1,
    zIndex: isDragging ? 1000 : 'auto',
  }

  return (
    <>
      {showInsertButtons && (
        <LineInsertButton
          onClick={() => onInsertLine(index)}
          position="before"
          compact={compact}
        />
      )}
      <div
        ref={setNodeRef}
        style={style}
        data-line-key={lineKey}
        className={`relative ${compact ? 'px-2 py-0.5' : 'p-3 lg:p-2'} rounded border cursor-pointer transition-all touch-manipulation ${
          line.corresp && selectedLineId === line.corresp
            ? 'bg-[var(--ds-surface-2)] border-[var(--ds-primary)]'
            : 'border-[var(--ds-border)] bg-[var(--ds-surface)] hover:bg-[var(--ds-surface-2)] hover:border-[var(--ds-primary)]'
        } ${isDragging ? 'shadow-lg ring-2 ring-[var(--ds-ring)]' : ''}`}
        onClick={() => onLineClick(line)}
        onMouseEnter={() => onLineHover?.(line.corresp)}
        onMouseLeave={() => onLineHover?.(null)}
      >
      <div className={`flex items-start ${compact ? 'gap-1.5' : 'gap-3'}`}>
        <div
          className={`cursor-move text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:hover:text-[var(--ds-fg)] ${compact ? 'p-0.5' : 'p-2'} touch-manipulation transition-colors`}
          title={t('dragToReorder')}
          {...attributes}
          {...listeners}
        >
          <svg className={`${compact ? 'w-4 h-4' : 'w-6 h-6'} pointer-events-none`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
          </svg>
        </div>
        <div className="flex-1 min-w-0">
          <div className={compact ? 'flex items-start gap-2' : ''}>
          <div className={compact ? 'flex-1 min-w-0' : ''}>
          {isEditing ? (
            <textarea
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={handleEditKey}
              onClick={(e) => e.stopPropagation()}
              rows={2}
              className={`w-full ${textSizeClass} ${compact ? 'leading-snug' : 'leading-relaxed'} p-1 rounded border border-[var(--ds-primary)] bg-[var(--ds-bg)] dark:text-[var(--ds-fg)] resize-y focus:outline-none focus:ring-2 focus:ring-[var(--ds-ring)]`}
            />
          ) : (
            <p
              className={`notranslate ${textSizeClass} ${compact ? 'leading-snug' : 'leading-relaxed'} dark:text-[var(--ds-fg)] break-words cursor-text`}
              translate="no"
              title={t('doubleClickToEdit')}
              onDoubleClick={(e) => {
                e.stopPropagation()
                startEdit()
              }}
            >
              {line.text || (
                <span className="text-[var(--ds-fg-muted)] italic">
                  {t('emptyLine')}
                </span>
              )}
            </p>
          )}
          </div>
          <div className={compact ? 'flex-shrink-0 flex items-center gap-2' : 'mt-1 flex items-center justify-between'}>
            <div className={`flex flex-wrap items-center text-xs ${compact ? 'gap-1' : 'gap-1 lg:gap-2'}`}>
              <span className="text-[var(--ds-fg-muted)]">{t('type')}: {line.type}</span>
              {line.subtype && (
                <>
                  <span className="text-[var(--ds-fg-muted)] dark:text-[var(--ds-fg-muted)] hidden lg:inline">|</span>
                  <span className="text-[var(--ds-fg-muted)]">{t('subtype')}: {line.subtype}</span>
                </>
              )}
              <span className="text-[var(--ds-fg-muted)] dark:text-[var(--ds-fg-muted)] hidden lg:inline">|</span>
              {hasZone ? (
                <span className="text-[var(--ds-fg-muted)]">
                  {t('zone')}: #{(zones?.findIndex((z) => z.id === linkedZoneId) ?? -1) + 1}
                </span>
              ) : (
                // No linked rectangle: flag it (the line has no image anchor).
                <span className="inline-flex items-center rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 font-medium">
                  {t('noZone')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
            {onRunLineOcr && hasZone && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onRunLineOcr(line)
                }}
                disabled={!!ocrBusyZoneId}
                title={t('ocr.zoneTitle')}
                data-testid="line-ocr-button"
                className={`${compact ? 'p-0.5' : 'p-2 -m-1'} text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {ocrBusy ? (
                  <Loader2 className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} animate-spin`} />
                ) : (
                  <ScanText className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
                )}
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation()
                setExpandedLineId(expandedLineId === lineKey ? null : lineKey)
              }}
              className={`${compact ? 'p-0.5' : 'p-2 -m-1'} text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:text-[var(--ds-fg-muted)] dark:hover:text-[var(--ds-fg)] transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer`}
              title={t('editProperties')}
            >
              <svg className={compact ? 'w-4 h-4' : 'w-5 h-5'} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </button>
            </div>
          </div>
          </div>
          
          {/* Inline edit form */}
          {expandedLineId === lineKey && (
            <LineEditForm
              line={line}
              lineIndex={index}
              availableTypes={availableTypes}
              availableSubtypes={availableSubtypes}
              zones={zones || []}
              unassignedZoneIds={unassignedZoneIds}
              onUpdateLine={onUpdateLineField}
              onDeleteLine={onDeleteLine}
              onClose={() => setExpandedLineId(null)}
              onClick={(e) => e.stopPropagation()}
            />
          )}
        </div>
      </div>
    </div>
    </>
  )
}
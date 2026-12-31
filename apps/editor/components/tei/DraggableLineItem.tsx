'use client'

import { useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Loader2, ScanText, Trash2 } from 'lucide-react'
import { TEILine, TEIZone } from '@/types/tei'
import { LineMetaForm } from './LineMetaForm'
import type { LineType } from '@/lib/line-types'
import { LEADING_CLASSES, LINE_PADDING_CLASSES, type LineSpacing } from '@/lib/use-text-view'
import { LineInsertButton } from './LineInsertButton'
import { useTranslations } from 'use-intl'

interface DraggableLineItemProps {
  line: TEILine
  index: number
  lineKey: string
  selectedLineId: string | null
  expandedLineId: string | null
  /** The types listed in the document's header, if it has the list. */
  lineTypes?: readonly LineType[]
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
  /** Less than the widest: less padding and smaller controls (more lines per screen). */
  spacing?: LineSpacing
}

export function DraggableLineItem({
  line,
  index,
  lineKey,
  selectedLineId,
  expandedLineId,
  lineTypes = [],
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
  spacing = 3,
}: DraggableLineItemProps) {
  const t = useTranslations('Editor')
  const compact = spacing < 3
  const leading = LEADING_CLASSES[spacing]

  // Type, subtype and zone are edited in place too. A line just added opens the
  // same fields, but without taking the focus from the image.
  const expanded = expandedLineId === lineKey
  const [focusMeta, setFocusMeta] = useState(false)
  const openMeta = (e: React.SyntheticEvent) => {
    e.stopPropagation()
    setFocusMeta(true)
    setExpandedLineId(lineKey)
  }
  const closeMeta = () => {
    setFocusMeta(false)
    setExpandedLineId(null)
  }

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
          spacing={spacing}
        />
      )}
      <div
        ref={setNodeRef}
        style={style}
        data-line-key={lineKey}
        className={`relative ${LINE_PADDING_CLASSES[spacing]} rounded border cursor-pointer transition-all touch-manipulation ${
          line.corresp && selectedLineId === line.corresp
            ? 'bg-blue-100 dark:bg-blue-900/50 border-[var(--ds-primary)] ring-1 ring-[var(--ds-primary)]' // unlike a line under the pointer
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
          {/* With the narrowest spacing the details float to the right of the last row of the text, or below it
              if that row has no room for them. */}
          <div
            className={spacing === 0 ? `flow-root cursor-text ${textSizeClass} ${leading}` : ''}
            onDoubleClick={(e) => {
              // The room beside the text, which is not part of the paragraph then.
              if (spacing > 0 || isEditing || e.target !== e.currentTarget) return
              e.stopPropagation()
              startEdit()
            }}
          >
          <div className={spacing === 0 && !isEditing ? 'contents' : ''}>
          {isEditing ? (
            <textarea
              autoFocus
              value={draft}
              data-unsaved-text={draft !== line.text || undefined} // read by lib/use-leave-guard.ts
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={handleEditKey}
              onClick={(e) => e.stopPropagation()}
              rows={2}
              className={`w-full ${textSizeClass} ${leading} p-1 rounded border border-[var(--ds-primary)] bg-[var(--ds-bg)] dark:text-[var(--ds-fg)] resize-y focus:outline-none focus:ring-2 focus:ring-[var(--ds-ring)]`}
            />
          ) : (
            <p
              className={`notranslate ${textSizeClass} ${leading} dark:text-[var(--ds-fg)] break-words cursor-text ${spacing === 0 ? 'inline' : ''}`}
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
          {/* Details on their own row under the text, so the text keeps the full width.
              No "Type:" / "Zone:" labels: the values are short and the tooltip names them. */}
          <div className={`${compact ? 'mt-0' : 'mt-1'} ${spacing === 0 ? 'float-right ml-1.5' : ''} flex items-center justify-between gap-2`}>
            <div
              className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--ds-fg-muted)] cursor-text"
              data-testid="line-meta"
              onDoubleClick={openMeta}
            >
              <span title={`${t('type')}: ${line.type}${line.subtype ? ` / ${t('subtype')}: ${line.subtype}` : ''}\n${t('doubleClickToEdit')}`}>
                {line.type}{line.subtype ? ` / ${line.subtype}` : ''}
              </span>
              {hasZone ? (
                <span title={t('zone')}>
                  #{(zones?.findIndex((z) => z.id === linkedZoneId) ?? -1) + 1}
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
                onDeleteLine(line)
              }}
              data-testid="line-delete-button"
              className={`${compact ? 'p-0.5' : 'p-2 -m-1'} text-[var(--ds-fg-muted)] hover:text-red-600 transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer`}
              title={t('deleteLine')}
              aria-label={t('deleteLine')}
            >
              <Trash2 className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
            </button>
            </div>
          </div>
          </div>

          {expanded && (
            <LineMetaForm
              line={line}
              lineTypes={lineTypes}
              availableTypes={availableTypes}
              availableSubtypes={availableSubtypes}
              zones={zones ?? []}
              unassignedZoneIds={unassignedZoneIds}
              focus={focusMeta}
              onSubmit={(updated) => onUpdateLineField(index, updated)}
              onClose={closeMeta}
            />
          )}
        </div>
      </div>
    </div>
    </>
  )
}
'use client'

import { useRef, useEffect, useState } from 'react'
import { Loader2, ScanText, SlidersHorizontal, Trash2 } from 'lucide-react'
import { TEIPage, TEILine } from '@/types/tei'
import { OcrEngineDialog } from '@/components/ocr/OcrEngineDialog'
import type { OcrEngineMeta } from '@/lib/ocr/types'
import { useTranslations } from 'next-intl'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  DragOverEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { DraggableLineItem } from './DraggableLineItem'
import { LineInsertButton } from './LineInsertButton'
import { ActiveDropIndicator } from './DropIndicator'

interface TEITextSectionProps {
  currentPage: TEIPage | undefined
  currentPageIndex: number
  totalPages: number
  selectedLineId: string | null
  expandedLineId: string | null
  availableTypes: string[]
  availableSubtypes: string[]
  onPageChange: (pageIndex: number) => void
  onAddNewLine: () => void
  onAddNewLineAt: (position: number) => void
  onLineClick: (line: TEILine) => void
  onUpdateLineField: (lineIndex: number, updatedLine: TEILine) => void
  onDeleteLine: (line: TEILine) => void
  onReorderLines: (newLines: TEILine[]) => void
  setExpandedLineId: (id: string | null) => void
  onLoadFile?: () => void
  onLineHover?: (corresp: string | null) => void
  /** Run OCR on a single zone and fill its corresponding line. */
  onRunZoneOcr?: (zoneId: string) => void
  /** Manually set the transcription for a zone (creates/updates its line). */
  onUpsertLineForZone?: (zoneId: string, text: string) => void
  /** Open the full-page OCR dialog. */
  onOpenPageOcr?: () => void
  /** Delete a zone (used for untranscribed regions). */
  onZoneDelete?: (zoneId: string) => void
  /** Id of the zone currently being OCR'd (spinner, disables buttons). */
  ocrBusyZoneId?: string | null
  /** OCR engine selection — shared by per-zone and full-page OCR. */
  ocrEngines?: OcrEngineMeta[]
  ocrEngineId?: string
  onOcrEngineChange?: (id: string) => void
}

export function TEITextSectionDnD({
  currentPage,
  currentPageIndex,
  totalPages,
  selectedLineId,
  expandedLineId,
  availableTypes,
  availableSubtypes,
  onPageChange,
  onAddNewLine,
  onAddNewLineAt,
  onLineClick,
  onUpdateLineField,
  onDeleteLine,
  onReorderLines,
  setExpandedLineId,
  onLoadFile,
  onLineHover,
  onRunZoneOcr,
  onUpsertLineForZone,
  onOpenPageOcr,
  onZoneDelete,
  ocrBusyZoneId,
  ocrEngines,
  ocrEngineId,
  onOcrEngineChange,
}: TEITextSectionProps) {
  const textContainerRef = useRef<HTMLDivElement>(null)
  const t = useTranslations('Editor')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [items, setItems] = useState<string[]>([])
  const [showInsertButtons, setShowInsertButtons] = useState(true)
  const [overId, setOverId] = useState<string | null>(null)
  const [engineDialogOpen, setEngineDialogOpen] = useState(false)
  const ocrAvailable =
    !!ocrEngines && ocrEngines.length > 0 && !!ocrEngineId && !!onOcrEngineChange

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // Initialize items to match current page lines (stable per-line ids).
  useEffect(() => {
    if (currentPage) {
      setItems(currentPage.lines.map(line => line.id))
    }
  }, [currentPage, currentPageIndex])

  // Auto-scroll to the newly expanded line. This effect runs after React has
  // committed the DOM, so the element already exists — no delay needed.
  useEffect(() => {
    if (!expandedLineId) return
    const el = textContainerRef.current?.querySelector(`[data-line-key="${expandedLineId}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [expandedLineId])

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string)
    setShowInsertButtons(false)
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { over } = event
    setOverId(over?.id as string | null)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)
    setOverId(null)
    setShowInsertButtons(true)

    if (!over || active.id === over.id || !currentPage) return

    const activeIndex = items.indexOf(active.id as string)
    const overIndex = items.indexOf(over.id as string)
    
    if (activeIndex !== -1 && overIndex !== -1) {
      // Remove the active item from its original position
      const newLines = [...currentPage.lines]
      const [movedLine] = newLines.splice(activeIndex, 1)
      
      // arrayMove semantics: after splicing the item out, inserting at
      // overIndex lands it at the drop target.
      const insertIndex = overIndex
      newLines.splice(insertIndex, 0, movedLine)
      onReorderLines(newLines)
      
      // Update items to reflect new order
      const newItems = [...items]
      const [movedItem] = newItems.splice(activeIndex, 1)
      newItems.splice(insertIndex, 0, movedItem)
      setItems(newItems)
      // expandedLineId is a stable line id, so it survives the reorder as-is.
    }
  }

  // Get the line for a stable id.
  const getLineFromId = (id: string) => {
    return currentPage?.lines.find(line => line.id === id) ?? null
  }

  const activeLine = activeId ? getLineFromId(activeId) : null

  // Zones on this page with no linked transcription line ("untranscribed").
  // Listed below the lines (with OCR/delete actions) and counted in the header
  // badge, so the middle zone column is no longer needed. The same zones are
  // flagged red on the image. `n` keeps the zone's 1-based number for display.
  const untranscribedZones = currentPage
    ? currentPage.zones
        .map((zone, i) => ({ zone, n: i + 1 }))
        .filter(({ zone }) => !currentPage.lines.some((line) => line.corresp === `#${zone.id}`))
    : []
  const unlinkedZoneCount = untranscribedZones.length
  // Zone ids not yet linked to any line — marked in the line's zone dropdown so
  // the editor can tell which regions are still free to assign.
  const unassignedZoneIds = new Set(untranscribedZones.map(({ zone }) => zone.id))

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="bg-[var(--ds-bg)] shadow-sm border-b dark:border-[var(--ds-border)]">
        <div className="px-3 lg:px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2 min-w-0">
              <svg className="w-5 h-5 text-[var(--ds-fg-muted)] flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <h2 className="text-lg font-medium text-[var(--ds-fg)] truncate">{t('teiText')}</h2>
              {currentPage && unlinkedZoneCount > 0 && (
                <span
                  title={t('unlinkedZonesHint')}
                  className="inline-flex items-center flex-shrink-0 rounded-full bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 text-xs font-medium px-2 py-0.5"
                >
                  {t('unlinkedZones', { count: unlinkedZoneCount })}
                </span>
              )}
            </div>
            {/* Page-level OCR controls + page navigation + add line */}
            {currentPage && totalPages > 0 && (
              <div className="flex items-center gap-2 flex-shrink-0">
                {onOpenPageOcr && (
                  <button
                    onClick={onOpenPageOcr}
                    title={t('ocr.pageTitle')}
                    data-testid="page-ocr-button"
                    className="text-xs px-2 py-1 rounded border border-[var(--ds-border)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
                  >
                    <ScanText className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">{t('ocr.page')}</span>
                  </button>
                )}
                {ocrAvailable && (
                  <button
                    onClick={() => setEngineDialogOpen(true)}
                    disabled={!!ocrBusyZoneId}
                    title={t('ocr.engineTitle')}
                    aria-label={t('ocr.engineTitle')}
                    data-testid="ocr-engine-button"
                    className="text-xs px-2 py-1 rounded border border-[var(--ds-border)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                )}
                <div className="flex items-center space-x-1 text-sm">
                  <button
                    onClick={() => onPageChange(Math.max(0, currentPageIndex - 1))}
                    disabled={currentPageIndex === 0}
                    className="p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:text-[var(--ds-fg-muted)] dark:hover:text-[var(--ds-fg)] disabled:opacity-50 disabled:cursor-not-allowed"
                    aria-label="Previous page"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                  <span className="text-[var(--ds-fg-muted)]">
                    {t('pageOf', { current: currentPageIndex + 1, total: totalPages })}
                  </span>
                  <button
                    onClick={() => onPageChange(Math.min(totalPages - 1, currentPageIndex + 1))}
                    disabled={currentPageIndex === totalPages - 1}
                    className="p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:text-[var(--ds-fg-muted)] dark:hover:text-[var(--ds-fg)] disabled:opacity-50 disabled:cursor-not-allowed"
                    aria-label="Next page"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
                <button
                  onClick={onAddNewLine}
                  className="px-2 py-1 text-xs bg-[var(--ds-primary)] hover:bg-[var(--ds-primary-hover)] text-white rounded-md transition-colors flex items-center gap-1 touch-manipulation cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 13H5m14 0l-4 4m4-4l-4-4" />
                  </svg>
                  {t('addLine')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {currentPage ? (
          <>
            {/* Scrollable content */}
            <div ref={textContainerRef} className="flex-1 overflow-y-auto p-3 lg:p-4">
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={items}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-1">
                    {/* Drop indicator at the very top */}
                    {activeId && overId && items.indexOf(overId) === 0 && items.indexOf(activeId) !== 0 && (
                      <ActiveDropIndicator />
                    )}
                    
                    {currentPage.lines.map((line, index) => {
                      const itemId = line.id
                      const isActive = activeId === itemId
                      const activeIndex = activeId ? items.indexOf(activeId) : -1
                      
                      // Show drop indicator after this item if:
                      // 1. Something is being dragged (activeId exists)
                      // 2. The cursor is over this item (overId === itemId)
                      // 3. We're not dragging the same item
                      // 4. And either:
                      //    - We're dragging from above (activeIndex < index)
                      //    - Or we're dragging from below and this is not the last item
                      const showDropAfter = activeId && overId === itemId && !isActive &&
                        (activeIndex < index || (activeIndex > index && index < currentPage.lines.length - 1))
                      
                      return (
                        <div key={itemId}>
                          <DraggableLineItem
                            line={line}
                            index={index}
                            lineKey={itemId}
                            selectedLineId={selectedLineId}
                            expandedLineId={expandedLineId}
                            availableTypes={availableTypes}
                            availableSubtypes={availableSubtypes}
                            zones={currentPage.zones}
                            unassignedZoneIds={unassignedZoneIds}
                            onLineClick={onLineClick}
                            onUpdateLineField={(_, updatedLine) => onUpdateLineField(index, updatedLine)}
                            onDeleteLine={onDeleteLine}
                            onInsertLine={onAddNewLineAt}
                            setExpandedLineId={setExpandedLineId}
                            showInsertButtons={showInsertButtons}
                            onLineHover={onLineHover}
                            onRunLineOcr={
                              onRunZoneOcr
                                ? (l) => {
                                    const zid = l.corresp?.replace('#', '')
                                    if (zid) onRunZoneOcr(zid)
                                  }
                                : undefined
                            }
                            ocrBusyZoneId={ocrBusyZoneId}
                          />
                          {showDropAfter && (
                            <ActiveDropIndicator />
                          )}
                        </div>
                      )
                    })}
                    
                    {/* Drop indicator at the very bottom */}
                    {activeId && overId && currentPage.lines.length > 0 && 
                     items.indexOf(overId) === currentPage.lines.length - 1 && 
                     items.indexOf(activeId) !== currentPage.lines.length - 1 && (
                      <ActiveDropIndicator />
                    )}
                    
                    {showInsertButtons && currentPage.lines.length > 0 && (
                      <LineInsertButton 
                        onClick={() => onAddNewLineAt(currentPage.lines.length)} 
                        position="after" 
                      />
                    )}
                  </div>
                </SortableContext>
                <DragOverlay>
                  {activeId && activeLine ? (
                    <div className="p-3 lg:p-2 rounded bg-[var(--ds-bg)] shadow-2xl ring-2 ring-[var(--ds-ring)] cursor-grabbing">
                      <div className="flex items-start gap-3">
                        <div className="p-2 text-[var(--ds-fg-muted)]">
                          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-base leading-relaxed dark:text-[var(--ds-fg)] break-words">
                            {activeLine.text}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </DragOverlay>
              </DndContext>

              {/* Untranscribed regions: zones with no linked line. Each can be
                  OCR'd (creates/fills its line) or deleted, replacing what the
                  old middle zone column used to offer. */}
              {untranscribedZones.length > 0 && (
                <div className="mt-4 pt-3 border-t border-[var(--ds-border)]">
                  <h3 className="text-xs font-medium text-[var(--ds-fg-muted)] mb-2 px-1">
                    {t('untranscribedRegions')} ({untranscribedZones.length})
                  </h3>
                  <div className="space-y-1">
                    {untranscribedZones.map(({ zone, n }) => {
                      const busy = ocrBusyZoneId === zone.id
                      return (
                        <div
                          key={zone.id}
                          className="flex items-center justify-between gap-2 p-2 rounded border border-dashed border-red-300 dark:border-red-800/60 bg-red-50/40 dark:bg-red-900/10"
                          onMouseEnter={() => onLineHover?.(`#${zone.id}`)}
                          onMouseLeave={() => onLineHover?.(null)}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="text-sm font-medium text-[var(--ds-fg)] flex-shrink-0">
                              #{n}
                            </span>
                            {onUpsertLineForZone ? (
                              // Manual transcription: typing here creates the
                              // line, so the zone moves into the list above.
                              <input
                                type="text"
                                defaultValue=""
                                placeholder={t('enterTranscription')}
                                aria-label={t('enterTranscription')}
                                data-testid="region-text-input"
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault()
                                    const v = e.currentTarget.value.trim()
                                    if (v) onUpsertLineForZone(zone.id, v)
                                  }
                                }}
                                onBlur={(e) => {
                                  const v = e.currentTarget.value.trim()
                                  if (v) onUpsertLineForZone(zone.id, v)
                                }}
                                className="flex-1 min-w-0 text-sm bg-transparent border-b border-transparent hover:border-[var(--ds-border)] focus:border-[var(--ds-primary)] focus:outline-none py-0.5 text-[var(--ds-fg)] placeholder:text-[var(--ds-fg-muted)] placeholder:italic"
                              />
                            ) : (
                              <span className="text-xs text-[var(--ds-fg-muted)] italic truncate">
                                {t('ocrNotYet')}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            {onRunZoneOcr && (
                              <button
                                onClick={() => onRunZoneOcr(zone.id)}
                                disabled={!!ocrBusyZoneId}
                                title={t('ocr.zoneTitle')}
                                data-testid="region-ocr-button"
                                className="p-1.5 text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] rounded cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {busy ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <ScanText className="w-4 h-4" />
                                )}
                              </button>
                            )}
                            {onZoneDelete && (
                              <button
                                onClick={() => onZoneDelete(zone.id)}
                                title={t('deleteZone')}
                                className="p-1.5 text-[var(--ds-fg-muted)] hover:text-red-600 dark:hover:text-red-400 rounded cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="text-center py-8 px-4">
            <p className="text-[var(--ds-fg-muted)] mb-3">{t('pleaseLoadFile')}</p>
            {onLoadFile && (
              <button
                onClick={onLoadFile}
                className="px-4 py-2 text-sm bg-[var(--ds-primary)] hover:bg-[var(--ds-primary-hover)] text-white rounded-md transition-colors cursor-pointer"
              >
                {t('loadXML')}
              </button>
            )}
          </div>
        )}
      </div>

      {ocrAvailable && (
        <OcrEngineDialog
          open={engineDialogOpen}
          onClose={() => setEngineDialogOpen(false)}
          engines={ocrEngines!}
          engineId={ocrEngineId!}
          onChange={onOcrEngineChange!}
        />
      )}
    </div>
  )
}
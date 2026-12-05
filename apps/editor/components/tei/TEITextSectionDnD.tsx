'use client'

import { useRef, useEffect, useState } from 'react'
import { ScanText, SlidersHorizontal, Undo2, Redo2, Rows3, Rows4 } from 'lucide-react'
import { TEIPage, TEILine } from '@/types/tei'
import { OcrEngineDialog } from '@/components/ocr/OcrEngineDialog'
import type { OcrEngineMeta } from '@/lib/ocr/types'
import { useTranslations } from 'use-intl'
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

// Font sizes for the transcription lines (#43), smallest first. The full class
// names are written out so Tailwind includes them in the build.
const TEXT_SIZE_CLASSES = ['text-sm', 'text-base', 'text-xl', 'text-2xl']
const DEFAULT_TEXT_SIZE = 1
const TEXT_SIZE_KEY = 'tei-editor-text-size'
// Narrow line spacing (more lines per screen), kept per browser.
const COMPACT_KEY = 'tei-editor-compact-lines'

interface TEITextSectionProps {
  currentPage: TEIPage | undefined
  currentPageIndex: number
  totalPages: number
  selectedLineId: string | null
  expandedLineId: string | null
  availableTypes: string[]
  availableSubtypes: string[]
  onPageChange: (pageIndex: number) => void
  /** Undo the last document edit (#236). */
  onUndo?: () => void
  /** Redo the last undone edit (#236). */
  onRedo?: () => void
  canUndo?: boolean
  canRedo?: boolean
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
  /** Open the full-page OCR dialog. */
  onOpenPageOcr?: () => void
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
  onUndo,
  onRedo,
  canUndo,
  canRedo,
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
  onOpenPageOcr,
  ocrBusyZoneId,
  ocrEngines,
  ocrEngineId,
  onOcrEngineChange,
}: TEITextSectionProps) {
  const textContainerRef = useRef<HTMLDivElement>(null)
  // The element that actually scrolls (the inner padded div does not — inside a
  // block parent its `flex-1` is inert, so its height equals its content). Reset
  // on page change targets this one.
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const t = useTranslations('Editor')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [items, setItems] = useState<string[]>([])
  const [showInsertButtons, setShowInsertButtons] = useState(true)
  const [overId, setOverId] = useState<string | null>(null)
  const [engineDialogOpen, setEngineDialogOpen] = useState(false)
  const [textSize, setTextSize] = useState(DEFAULT_TEXT_SIZE)
  const [compact, setCompact] = useState(false)

  // Read the saved text size on the client to avoid a hydration mismatch.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(TEXT_SIZE_KEY)
      if (saved === null) return
      const n = Number(saved)
      if (Number.isInteger(n) && n >= 0 && n < TEXT_SIZE_CLASSES.length) {
        setTextSize(n)
      }
    } catch {
      // localStorage unavailable (private mode etc.) — keep the default size.
    }
  }, [])

  // Read the saved line spacing the same way (separate effect: the one above
  // returns early when no text size was saved).
  useEffect(() => {
    try {
      setCompact(localStorage.getItem(COMPACT_KEY) === '1')
    } catch {
      // localStorage unavailable — keep the normal spacing.
    }
  }, [])

  const toggleCompact = () => {
    const next = !compact
    setCompact(next)
    try {
      localStorage.setItem(COMPACT_KEY, next ? '1' : '0')
    } catch {
      // localStorage unavailable — the spacing still changes for this visit.
    }
  }

  const changeTextSize = (next: number) => {
    setTextSize(next)
    try {
      localStorage.setItem(TEXT_SIZE_KEY, String(next))
    } catch {
      // localStorage unavailable — the size still changes for this visit.
    }
  }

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

  // Return the transcription list to the top when the page changes (#236).
  // Operators usually scroll to the bottom of a page before advancing, so
  // without this the next page opens already scrolled down.
  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 })
  }, [currentPageIndex])

  // Auto-scroll to the newly expanded line. This effect runs after React has
  // committed the DOM, so the element already exists — no delay needed.
  useEffect(() => {
    if (!expandedLineId) return
    const el = textContainerRef.current?.querySelector(`[data-line-key="${expandedLineId}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [expandedLineId])

  // Bring the selected line into view, e.g. after a rectangle is clicked on the
  // image. 'nearest' leaves the list still when the line is already visible
  // (as it is when the click came from the list itself).
  useEffect(() => {
    if (!selectedLineId) return
    // selectedLineId is the line's corresp ("#zone"); the DOM is keyed by line id.
    const line = currentPage?.lines.find(l => l.corresp === selectedLineId)
    if (!line) return
    const el = textContainerRef.current?.querySelector(`[data-line-key="${CSS.escape(line.id)}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    // Only a new selection scrolls; editing the page must not move the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLineId])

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
  // Unified model: every zone has a line, so "untranscribed" = a zone whose
  // linked line is still empty. Counted in the header badge; the same zones are
  // flagged red on the image.
  const untranscribedCount = currentPage
    ? currentPage.zones.filter((zone) => {
        const line = currentPage.lines.find((l) => l.corresp === `#${zone.id}`)
        return !line || !line.text.trim()
      }).length
    : 0
  // Zone ids not linked to any line — marked in the line's zone dropdown so the
  // editor can tell which regions are still free to assign (rare in the unified
  // model, but kept for documents edited by hand).
  const unassignedZoneIds = new Set(
    (currentPage?.zones ?? [])
      .filter((zone) => !currentPage!.lines.some((l) => l.corresp === `#${zone.id}`))
      .map((zone) => zone.id),
  )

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
              {currentPage && untranscribedCount > 0 && (
                <span
                  title={t('unlinkedZonesHint')}
                  className="inline-flex items-center flex-shrink-0 rounded-full bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 text-xs font-medium px-2 py-0.5"
                >
                  {t('unlinkedZones', { count: untranscribedCount })}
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
                <div className="flex items-center gap-0.5">
                  <button
                    onClick={() => changeTextSize(textSize - 1)}
                    disabled={textSize === 0}
                    title={t('textSmaller')}
                    aria-label={t('textSmaller')}
                    className="px-1 text-xs font-medium text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer"
                  >
                    A−
                  </button>
                  <button
                    onClick={() => changeTextSize(textSize + 1)}
                    disabled={textSize === TEXT_SIZE_CLASSES.length - 1}
                    title={t('textLarger')}
                    aria-label={t('textLarger')}
                    className="px-1 text-xs font-medium text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer"
                  >
                    A＋
                  </button>
                  <button
                    onClick={toggleCompact}
                    title={compact ? t('lineSpacingNormal') : t('lineSpacingCompact')}
                    aria-label={t('lineSpacingCompact')}
                    aria-pressed={compact}
                    data-testid="compact-lines-button"
                    className={`p-1 transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer ${compact ? 'text-[var(--ds-primary)] bg-[var(--ds-surface-2)]' : 'text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'}`}
                  >
                    {compact ? <Rows4 className="w-3.5 h-3.5" /> : <Rows3 className="w-3.5 h-3.5" />}
                  </button>
                </div>
                {(onUndo || onRedo) && (
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={onUndo}
                      disabled={!canUndo}
                      title={t('undo')}
                      aria-label={t('undo')}
                      data-testid="undo-button"
                      className="p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:text-[var(--ds-fg-muted)] dark:hover:text-[var(--ds-fg)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer"
                    >
                      <Undo2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={onRedo}
                      disabled={!canRedo}
                      title={t('redo')}
                      aria-label={t('redo')}
                      data-testid="redo-button"
                      className="p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] dark:text-[var(--ds-fg-muted)] dark:hover:text-[var(--ds-fg)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer"
                    >
                      <Redo2 className="w-4 h-4" />
                    </button>
                  </div>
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
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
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
                  <div className={compact ? 'space-y-0.5' : 'space-y-1'}>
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
                            textSizeClass={TEXT_SIZE_CLASSES[textSize]}
                            compact={compact}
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
                        compact={compact}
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
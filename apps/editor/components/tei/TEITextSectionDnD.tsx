'use client'

import { useRef, useEffect, useState } from 'react'
import { TEIPage, TEILine } from '@/types/tei'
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
import type { LineType } from '@/lib/line-types'
import type { LineSpacing } from '@/lib/use-text-view'
import { LineInsertButton } from './LineInsertButton'
import { ActiveDropIndicator } from './DropIndicator'

interface TEITextSectionProps {
  currentPage: TEIPage | undefined
  currentPageIndex: number
  selectedLineId: string | null
  expandedLineId: string | null
  lineTypes: readonly LineType[]
  availableTypes: string[]
  availableSubtypes: string[]
  onAddNewLineAt: (position: number) => void
  onLineClick: (line: TEILine) => void
  onUpdateLineField: (lineIndex: number, updatedLine: TEILine) => void
  onDeleteLine: (line: TEILine) => void
  onReorderLines: (newLines: TEILine[]) => void
  setExpandedLineId: (id: string | null) => void
  onLineHover?: (corresp: string | null) => void
  /** Run OCR on a single zone and fill its corresponding line. */
  onRunZoneOcr?: (zoneId: string) => void
  /** Id of the zone currently being OCR'd (spinner, disables buttons). */
  ocrBusyZoneId?: string | null
  /** Class of the text size and the line spacing, set in the settings panel. */
  textSizeClass: string
  spacing: LineSpacing
}

export function TEITextSectionDnD({
  currentPage,
  currentPageIndex,
  selectedLineId,
  expandedLineId,
  lineTypes,
  availableTypes,
  availableSubtypes,
  onAddNewLineAt,
  onLineClick,
  onUpdateLineField,
  onDeleteLine,
  onReorderLines,
  setExpandedLineId,
  onLineHover,
  onRunZoneOcr,
  ocrBusyZoneId,
  textSizeClass,
  spacing,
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
  const seenRef = useRef<{ page: number; lines: number } | null>(null)
  useEffect(() => {
    const seen = seenRef.current
    const lines = currentPage?.lines ?? []
    if (!expandedLineId) return
    // A line added at the end: go right to the bottom and at once, so that the button after it stays under the
    // pointer and can be pressed again.
    const added = seen?.page === currentPageIndex && lines.length > seen.lines
    if (added && lines[lines.length - 1]?.id === expandedLineId) {
      const list = scrollContainerRef.current
      list?.scrollTo({ top: list.scrollHeight })
      return
    }
    const el = textContainerRef.current?.querySelector(`[data-line-key="${expandedLineId}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    // Only opening a line scrolls; editing the page must not move the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedLineId])
  // After the effect above, so that it still sees the list as it was before.
  useEffect(() => {
    seenRef.current = { page: currentPageIndex, lines: currentPage?.lines.length ?? 0 }
  }, [currentPage, currentPageIndex])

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
                  <div className={spacing < 2 ? 'space-y-0.5' : 'space-y-1'}>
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
                            lineTypes={lineTypes}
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
                            textSizeClass={textSizeClass}
                            spacing={spacing}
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
                    
                    {showInsertButtons && (
                      <LineInsertButton
                        onClick={() => onAddNewLineAt(currentPage.lines.length)}
                        position="after"
                        spacing={currentPage.lines.length ? spacing : 3}
                        alone={!currentPage.lines.length}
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
            <p className="text-[var(--ds-fg-muted)]">{t('pleaseLoadFile')}</p>
          </div>
        )}
      </div>

    </div>
  )
}
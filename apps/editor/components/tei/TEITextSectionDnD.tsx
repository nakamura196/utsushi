'use client'

import { useRef, useEffect, useState } from 'react'
import { TEIPage, TEILine } from '@/types/tei'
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
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { DraggableLineItem } from './DraggableLineItem'
import { LineInsertButton } from './LineInsertButton'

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
  setExpandedLineId
}: TEITextSectionProps) {
  const textContainerRef = useRef<HTMLDivElement>(null)
  const t = useTranslations('Editor')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [items, setItems] = useState<string[]>([])
  const [showInsertButtons, setShowInsertButtons] = useState(true)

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

  // Initialize items to match current page lines
  useEffect(() => {
    if (currentPage) {
      // Always sync items with the actual order in currentPage.lines
      setItems(currentPage.lines.map((_, index) => `${currentPageIndex}-${index}`))
    }
  }, [currentPage, currentPageIndex])

  // Auto-scroll to newly expanded line
  useEffect(() => {
    if (expandedLineId && textContainerRef.current) {
      setTimeout(() => {
        const expandedElement = textContainerRef.current?.querySelector(`[data-line-key="${expandedLineId}"]`)
        if (expandedElement) {
          expandedElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        }
      }, 100)
    }
  }, [expandedLineId])

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string)
    setShowInsertButtons(false)
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event

    if (active.id !== over?.id) {
      setItems((items) => {
        const oldIndex = items.indexOf(active.id as string)
        const newIndex = items.indexOf(over?.id as string)

        if (oldIndex !== -1 && newIndex !== -1) {
          return arrayMove(items, oldIndex, newIndex)
        }
        return items
      })
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)
    setShowInsertButtons(true)

    if (active.id !== over?.id && currentPage) {
      // Get indices from the current items array (visual order)
      const oldIndex = items.indexOf(active.id as string)
      const newIndex = items.indexOf(over?.id as string)
      
      if (oldIndex !== -1 && newIndex !== -1) {
        // Get the current visual order of lines based on items array
        const currentVisualOrder = items.map(itemId => {
          const lineIndex = parseInt(itemId.split('-')[1])
          return currentPage.lines[lineIndex]
        })
        
        // Apply the reordering to the visual order
        const newLines = arrayMove(currentVisualOrder, oldIndex, newIndex)
        onReorderLines(newLines)
        
        // Update expandedLineId if necessary
        if (expandedLineId === active.id) {
          setExpandedLineId(`${currentPageIndex}-${newIndex}`)
        }
      }
    }
  }

  // Get the actual line based on current visual order
  const getLineFromId = (id: string) => {
    if (!currentPage || !items.length) return null
    const visualIndex = items.indexOf(id)
    if (visualIndex === -1) return null
    const originalIndex = parseInt(items[visualIndex].split('-')[1])
    return currentPage.lines[originalIndex]
  }

  const activeLine = activeId ? getLineFromId(activeId) : null

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700">
        <div className="px-3 lg:px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <svg className="w-5 h-5 text-gray-600 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <h2 className="text-lg font-medium text-gray-900 dark:text-white">TEI Text</h2>
            </div>
            {/* Page info and navigation controls */}
            {currentPage && totalPages > 0 && (
              <div className="flex items-center space-x-2 text-sm">
                <button
                  onClick={() => onPageChange(Math.max(0, currentPageIndex - 1))}
                  disabled={currentPageIndex === 0}
                  className="p-1 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                  aria-label="Previous page"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <span className="text-gray-600 dark:text-gray-400">
                  {t('pageOf', { current: currentPageIndex + 1, total: totalPages })}
                </span>
                <button
                  onClick={() => onPageChange(Math.min(totalPages - 1, currentPageIndex + 1))}
                  disabled={currentPageIndex === totalPages - 1}
                  className="p-1 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                  aria-label="Next page"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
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
            {/* Header section */}
            <div className="bg-gray-50 dark:bg-gray-800/50 border-b dark:border-gray-700 px-3 lg:px-4 py-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-medium text-gray-900 dark:text-white">
                    {t('pageNumber', { number: currentPage.n })}
                  </h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                    {t('lineCount', { count: currentPage.lines.length })}
                  </p>
                </div>
                <button
                  onClick={onAddNewLine}
                  className="px-3 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors flex items-center gap-1 touch-manipulation"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 13H5m14 0l-4 4m4-4l-4-4" />
                  </svg>
                  {t('addLine') || 'Add Line'}
                </button>
              </div>
            </div>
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
                  <div className="space-y-2">
                    {items.map((itemId, visualIndex) => {
                      const originalIndex = parseInt(itemId.split('-')[1])
                      const line = currentPage.lines[originalIndex]
                      if (!line) return null
                      return (
                        <DraggableLineItem
                          key={itemId}
                          line={line}
                          index={visualIndex}
                          lineKey={itemId}
                          selectedLineId={selectedLineId}
                          expandedLineId={expandedLineId}
                          availableTypes={availableTypes}
                          availableSubtypes={availableSubtypes}
                          zones={currentPage.zones}
                          onLineClick={onLineClick}
                          onUpdateLineField={(_, updatedLine) => onUpdateLineField(originalIndex, updatedLine)}
                          onDeleteLine={onDeleteLine}
                          onInsertLine={onAddNewLineAt}
                          setExpandedLineId={setExpandedLineId}
                          showInsertButtons={showInsertButtons}
                        />
                      )
                    })}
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
                    <div className="p-3 lg:p-2 rounded bg-white dark:bg-gray-800 shadow-2xl ring-2 ring-blue-500 cursor-grabbing">
                      <div className="flex items-start gap-3">
                        <div className="p-2 text-gray-400">
                          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-base leading-relaxed dark:text-gray-200 break-words">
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
          <div className="text-center py-8">
            <p className="text-gray-500 dark:text-gray-400">Please load a TEI/XML file to start editing</p>
          </div>
        )}
      </div>
    </div>
  )
}
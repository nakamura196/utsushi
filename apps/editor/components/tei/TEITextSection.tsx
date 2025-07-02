'use client'

import { useRef, useEffect } from 'react'
import { TEIPage, TEILine } from '@/types/tei'
import { LineEditForm } from './LineEditForm'

interface TEITextSectionProps {
  currentPage: TEIPage | undefined
  currentPageIndex: number
  totalPages: number
  selectedLineId: string | null
  editingLineId: string | null
  editingText: string
  expandedLineId: string | null
  draggedIndex: number | null
  dragOverIndex: number | null
  availableTypes: string[]
  availableSubtypes: string[]
  onPageChange: (pageIndex: number) => void
  onAddNewLine: () => void
  onLineClick: (line: TEILine) => void
  onLineDoubleClick: (line: TEILine) => void
  onEditingTextChange: (text: string) => void
  onSaveLineEdit: (line: TEILine) => void
  onUpdateLineField: (lineIndex: number, updatedLine: TEILine) => void
  onDeleteLine: (line: TEILine) => void
  onDragStart: (e: React.DragEvent, index: number) => void
  onDragEnd: (e: React.DragEvent) => void
  onDragOver: (e: React.DragEvent, index: number) => void
  onDragLeave: () => void
  onDrop: (e: React.DragEvent, index: number) => void
  setEditingLineId: (id: string | null) => void
  setEditingText: (text: string) => void
  setExpandedLineId: (id: string | null) => void
}

export function TEITextSection({
  currentPage,
  currentPageIndex,
  totalPages,
  selectedLineId,
  editingLineId,
  editingText,
  expandedLineId,
  dragOverIndex,
  availableTypes,
  availableSubtypes,
  onPageChange,
  onAddNewLine,
  onLineClick,
  onEditingTextChange,
  onSaveLineEdit,
  onUpdateLineField,
  onDeleteLine,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  setEditingLineId,
  setEditingText,
  setExpandedLineId
}: TEITextSectionProps) {
  const textContainerRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to newly expanded line
  useEffect(() => {
    if (expandedLineId && textContainerRef.current) {
      // Small delay to ensure DOM is updated
      setTimeout(() => {
        const expandedElement = textContainerRef.current?.querySelector(`[data-line-key="${expandedLineId}"]`)
        if (expandedElement) {
          expandedElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        }
      }, 100)
    }
  }, [expandedLineId])

  return (
    <div className="w-full flex flex-col h-full overflow-hidden">
      <div className="bg-white dark:bg-gray-800 m-2 lg:m-4 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
        <div className="p-3 lg:p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <svg className="w-5 h-5 text-gray-600 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <h2 className="text-lg font-medium text-gray-900 dark:text-white">TEI Text</h2>
            </div>
            {/* Page navigation */}
            {totalPages > 0 && (
              <div className="flex items-center bg-gray-100 dark:bg-gray-700 rounded-md p-1">
                <button
                  onClick={() => onPageChange(Math.max(0, currentPageIndex - 1))}
                  disabled={currentPageIndex === 0}
                  className="p-2 lg:p-1 rounded disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white dark:hover:bg-gray-600 transition-colors touch-manipulation"
                  title="Previous Page"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                
                <span className="text-sm text-gray-700 dark:text-gray-300 font-medium px-3 min-w-[80px] text-center">
                  {currentPageIndex + 1} / {totalPages}
                </span>
                
                <button
                  onClick={() => onPageChange(Math.min(totalPages - 1, currentPageIndex + 1))}
                  disabled={currentPageIndex === totalPages - 1}
                  className="p-2 lg:p-1 rounded disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white dark:hover:bg-gray-600 transition-colors touch-manipulation"
                  title="Next Page"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Text content area */}
      <div className="flex-1 flex flex-col overflow-hidden px-2 lg:px-4 pb-2 lg:pb-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 flex flex-col overflow-hidden flex-1">
          {currentPage ? (
            <>
              {/* Fixed header */}
              <div className="p-3 lg:p-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                  <h3 className="text-base font-medium text-gray-700 dark:text-gray-300">Page {currentPage.n} Content</h3>
                  <button
                    onClick={onAddNewLine}
                    className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors touch-manipulation self-start sm:self-auto"
                  >
                    + Add Line
                  </button>
                </div>
              </div>
              {/* Scrollable content */}
              <div ref={textContainerRef} className="flex-1 overflow-y-auto p-3 lg:p-4">
                <div className="space-y-2">
                {currentPage.lines.map((line, index) => {
                  const lineKey = `${currentPageIndex}-${index}`
                  return (
                    <div
                      key={lineKey}
                      data-line-key={lineKey}
                      className={`p-3 lg:p-2 rounded cursor-pointer transition-colors touch-manipulation ${
                        selectedLineId === line.corresp 
                          ? 'bg-blue-100 dark:bg-blue-900/30 border-l-4 border-blue-500' 
                          : 'hover:bg-gray-100 dark:hover:bg-gray-700'
                      } ${
                        dragOverIndex === index 
                          ? 'border-t-4 border-blue-400' 
                          : ''
                      }`}
                      draggable
                      onDragStart={(e) => onDragStart(e, index)}
                      onDragEnd={onDragEnd}
                      onDragOver={(e) => onDragOver(e, index)}
                      onDragLeave={onDragLeave}
                      onDrop={(e) => onDrop(e, index)}
                      onClick={(e) => {
                        // Don't trigger click when form is expanded
                        if (expandedLineId === lineKey) {
                          e.stopPropagation()
                          setExpandedLineId(null)
                          return
                        }
                        // Handle single click
                        onLineClick(line)
                      }}
                    >
                      <div className="flex items-start space-x-2">
                        <div className="cursor-move text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 pt-0.5 touch-manipulation" title="Drag to reorder">
                          <svg className="w-5 h-5 lg:w-4 lg:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                          </svg>
                        </div>
                        <span className="text-xs text-gray-500 dark:text-gray-400 font-mono w-12 flex-shrink-0">{line.n}</span>
                        <div className="flex-1 min-w-0">
                          {editingLineId === line.corresp ? (
                            <input
                              type="text"
                              value={editingText}
                              onChange={(e) => onEditingTextChange(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  onSaveLineEdit(line)
                                } else if (e.key === 'Escape') {
                                  setEditingLineId(null)
                                }
                              }}
                              onBlur={() => onSaveLineEdit(line)}
                              className="w-full p-2 lg:p-1 border rounded text-base dark:bg-gray-700 dark:border-gray-600 dark:text-white touch-manipulation"
                              autoFocus
                            />
                          ) : (
                            <p 
                              className="text-base leading-relaxed cursor-text dark:text-gray-200 break-words"
                              onDoubleClick={() => {
                                setEditingLineId(line.corresp)
                                setEditingText(line.text)
                              }}
                            >
                              {line.text}
                            </p>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-1 lg:gap-2 text-xs">
                            {line.subtype && (
                              <>
                                <span className="text-gray-500 dark:text-gray-400 italic">({line.subtype})</span>
                                <span className="text-gray-400 dark:text-gray-600 hidden lg:inline">|</span>
                              </>
                            )}
                            <span className="text-gray-500 dark:text-gray-400">Type: {line.type}</span>
                            <span className="text-gray-400 dark:text-gray-600 hidden lg:inline">|</span>
                            <span className="text-gray-500 dark:text-gray-400">Zone: {line.corresp || 'None'}</span>
                          </div>
                          
                          {/* Inline edit form */}
                          {expandedLineId === lineKey && (
                            <LineEditForm
                              line={line}
                              lineIndex={index}
                              availableTypes={availableTypes}
                              availableSubtypes={availableSubtypes}
                              zones={currentPage.zones}
                              onUpdateLine={onUpdateLineField}
                              onDeleteLine={onDeleteLine}
                              onClick={(e) => e.stopPropagation()}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-8">
              <svg className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <p className="text-sm text-gray-500 dark:text-gray-400">No document loaded</p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">Upload or select a TEI/XML file to begin</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
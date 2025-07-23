'use client'

import { useRef, useEffect } from 'react'
import { TEIPage, TEILine } from '@/types/tei'
import { LineEditForm } from './LineEditForm'
import { useTranslations } from 'next-intl'

interface TEITextSectionProps {
  currentPage: TEIPage | undefined
  currentPageIndex: number
  totalPages: number
  selectedLineId: string | null
  expandedLineId: string | null
  draggedIndex: number | null
  dragOverIndex: number | null
  availableTypes: string[]
  availableSubtypes: string[]
  onPageChange: (pageIndex: number) => void
  onAddNewLine: () => void
  onLineClick: (line: TEILine) => void
  onUpdateLineField: (lineIndex: number, updatedLine: TEILine) => void
  onDeleteLine: (line: TEILine) => void
  onDragStart: (e: React.DragEvent, index: number) => void
  onDragEnd: (e: React.DragEvent) => void
  onDragOver: (e: React.DragEvent, index: number) => void
  onDragLeave: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent, index: number) => void
  setExpandedLineId: (id: string | null) => void
}

export function TEITextSection({
  currentPage,
  currentPageIndex,
  totalPages,
  selectedLineId,
  expandedLineId,
  dragOverIndex,
  availableTypes,
  availableSubtypes,
  onPageChange,
  onAddNewLine,
  onLineClick,
  onUpdateLineField,
  onDeleteLine,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  setExpandedLineId
}: TEITextSectionProps) {
  const textContainerRef = useRef<HTMLDivElement>(null)
  const t = useTranslations('Editor')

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
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  {t('addLine') || 'Add Line'}
                </button>
              </div>
            </div>
            {/* Scrollable content */}
            <div ref={textContainerRef} className="flex-1 overflow-y-auto p-3 lg:p-4">
              <div className="space-y-2">
              {currentPage.lines.map((line, index) => {
                const lineKey = `${currentPageIndex}-${index}`
                return (
                  <div key={lineKey}>
                    {dragOverIndex === index && (
                      <div className="h-1 bg-blue-500 dark:bg-blue-400 rounded-full my-1 animate-pulse" />
                    )}
                    <div
                      id={`line-${index}`}
                      data-line-key={lineKey}
                      className={`p-3 lg:p-2 rounded cursor-pointer transition-all touch-manipulation ${
                        selectedLineId === line.corresp 
                          ? 'bg-blue-100 dark:bg-blue-900/30 border-l-4 border-blue-500' 
                          : 'hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                    onDragOver={(e) => onDragOver(e, index)}
                    onDragLeave={onDragLeave}
                    onDrop={(e) => onDrop(e, index)}
                    onClick={() => {
                      // Handle single click
                      onLineClick(line)
                    }}
                  >
                    <div className="flex items-start gap-3">
                      <div 
                        className="cursor-move text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-2 touch-manipulation" 
                        title="Drag to reorder"
                        draggable
                        onDragStart={(e) => {
                          e.stopPropagation()
                          onDragStart(e, index)
                        }}
                        onDragEnd={(e) => {
                          e.stopPropagation()
                          onDragEnd(e)
                        }}
                      >
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-base leading-relaxed dark:text-gray-200 break-words">
                          {line.text}
                        </p>
                        <div className="mt-1 flex items-center justify-between">
                          <div className="flex flex-wrap items-center gap-1 lg:gap-2 text-xs">
                            <span className="text-gray-500 dark:text-gray-400">{t('type')}: {line.type}</span>
                            {line.subtype && (
                              <>
                                <span className="text-gray-400 dark:text-gray-600 hidden lg:inline">|</span>
                                <span className="text-gray-500 dark:text-gray-400">{t('subtype')}: {line.subtype}</span>
                              </>
                            )}
                            <span className="text-gray-400 dark:text-gray-600 hidden lg:inline">|</span>
                            <span className="text-gray-500 dark:text-gray-400">
                              {t('zone')}: {(() => {
                                if (!line.corresp || !currentPage.zones) return t('none')
                                const zoneId = line.corresp.replace('#', '')
                                const zoneIndex = currentPage.zones.findIndex(z => z.id === zoneId)
                                return zoneIndex >= 0 ? `#${zoneIndex + 1}` : t('none')
                              })()}
                            </span>
                            <span className="text-gray-400 dark:text-gray-600 hidden lg:inline">|</span>
                            <span className="text-gray-500 dark:text-gray-400">{t('line')}: {(parseInt(line.n) || 0) + 1}</span>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              setExpandedLineId(expandedLineId === lineKey ? null : lineKey)
                            }}
                            className="p-2 -m-1 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors rounded-md hover:bg-gray-100 dark:hover:bg-gray-700"
                            title={t('editProperties')}
                          >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </button>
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
                            onClose={() => setExpandedLineId(null)}
                            onClick={(e) => e.stopPropagation()}
                          />
                        )}
                      </div>
                    </div>
                    </div>
                  </div>
                )
              })}
              {dragOverIndex === currentPage.lines.length && (
                <div className="h-1 bg-blue-500 dark:bg-blue-400 rounded-full my-1 animate-pulse" />
              )}
              </div>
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
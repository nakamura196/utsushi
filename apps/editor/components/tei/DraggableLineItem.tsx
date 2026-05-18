'use client'

import { useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { TEILine, TEIZone } from '@/types/tei'
import { LineEditForm } from './LineEditForm'
import { LineInsertButton } from './LineInsertButton'
import { useTranslations } from 'next-intl'

interface DraggableLineItemProps {
  line: TEILine
  index: number
  lineKey: string
  selectedLineId: string | null
  expandedLineId: string | null
  availableTypes: string[]
  availableSubtypes: string[]
  zones: TEIZone[] | undefined
  onLineClick: (line: TEILine) => void
  onUpdateLineField: (lineIndex: number, updatedLine: TEILine) => void
  onDeleteLine: (line: TEILine) => void
  onInsertLine: (position: number) => void
  setExpandedLineId: (id: string | null) => void
  showInsertButtons: boolean
  onLineHover?: (corresp: string | null) => void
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
  onLineClick,
  onUpdateLineField,
  onDeleteLine,
  onInsertLine,
  setExpandedLineId,
  showInsertButtons,
  onLineHover
}: DraggableLineItemProps) {
  const t = useTranslations('Editor')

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
        />
      )}
      <div
        ref={setNodeRef}
        style={style}
        data-line-key={lineKey}
        className={`relative p-3 lg:p-2 rounded cursor-pointer transition-all touch-manipulation ${
          line.corresp && selectedLineId === line.corresp
            ? 'bg-blue-100 dark:bg-blue-900/30 border-l-4 border-blue-500'
            : 'hover:bg-gray-100 dark:hover:bg-gray-700'
        } ${isDragging ? 'shadow-lg ring-2 ring-blue-500' : ''}`}
        onClick={() => onLineClick(line)}
        onMouseEnter={() => onLineHover?.(line.corresp)}
        onMouseLeave={() => onLineHover?.(null)}
      >
      <div className="flex items-start gap-3">
        <div 
          className="cursor-move text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-2 touch-manipulation transition-colors"
          title={t('dragToReorder')}
          {...attributes}
          {...listeners}
        >
          <svg className="w-6 h-6 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
          </svg>
        </div>
        <div className="flex-1 min-w-0">
          {isEditing ? (
            <textarea
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={handleEditKey}
              onClick={(e) => e.stopPropagation()}
              rows={2}
              className="w-full text-base leading-relaxed p-1 rounded border border-blue-400 bg-white dark:bg-gray-800 dark:text-gray-200 resize-y focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          ) : (
            <p
              className="text-base leading-relaxed dark:text-gray-200 break-words cursor-text"
              title={t('doubleClickToEdit')}
              onDoubleClick={(e) => {
                e.stopPropagation()
                startEdit()
              }}
            >
              {line.text || (
                <span className="text-gray-400 dark:text-gray-500 italic">
                  {t('emptyLine')}
                </span>
              )}
            </p>
          )}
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
                  if (!line.corresp || !zones) return t('none')
                  const zoneId = line.corresp.replace('#', '')
                  const zoneIndex = zones.findIndex(z => z.id === zoneId)
                  return zoneIndex >= 0 ? `#${zoneIndex + 1}` : t('none')
                })()}
              </span>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation()
                setExpandedLineId(expandedLineId === lineKey ? null : lineKey)
              }}
              className="p-2 -m-1 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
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
              zones={zones || []}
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
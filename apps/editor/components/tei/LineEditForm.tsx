'use client'

import { TEILine, TEIZone } from '@/types/tei'
import { ComboboxInput } from '@/components/ui/ComboboxInput'

interface LineEditFormProps {
  line: TEILine
  lineIndex: number
  availableTypes: string[]
  availableSubtypes: string[]
  zones: TEIZone[]
  onUpdateLine: (lineIndex: number, updatedLine: TEILine) => void
  onDeleteLine: (line: TEILine) => void
  onClick?: (e: React.MouseEvent) => void
}

export function LineEditForm({
  line,
  lineIndex,
  availableTypes,
  availableSubtypes,
  zones,
  onUpdateLine,
  onDeleteLine,
  onClick
}: LineEditFormProps) {
  return (
    <div 
      className="mt-3 p-3 lg:p-3 bg-gray-50 dark:bg-gray-700 rounded border border-gray-200 dark:border-gray-600"
      onClick={onClick}
    >
      <div className="mb-3">
        <label htmlFor={`line-text-${lineIndex}`} className="block text-xs font-medium mb-2 dark:text-gray-200">Text</label>
        <textarea
          id={`line-text-${lineIndex}`}
          value={line.text}
          onChange={(e) => {
            e.stopPropagation()
            const updatedLine = { ...line, text: e.target.value }
            onUpdateLine(lineIndex, updatedLine)
          }}
          className="w-full p-3 lg:p-2 text-sm border rounded dark:bg-gray-600 dark:border-gray-500 dark:text-white touch-manipulation"
          rows={3}
          onClick={(e) => e.stopPropagation()}
        />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`line-type-${lineIndex}`} className="block text-xs font-medium mb-2 dark:text-gray-200">Type</label>
          <ComboboxInput
            id={`line-type-${lineIndex}`}
            value={line.type}
            onChange={(newValue) => {
              const updatedLine = { ...line, type: newValue }
              onUpdateLine(lineIndex, updatedLine)
            }}
            options={availableTypes}
            className="w-full p-2 lg:p-1 text-sm border rounded dark:bg-gray-600 dark:border-gray-500 dark:text-white touch-manipulation"
            placeholder="e.g. line, heading, paragraph"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
        
        <div>
          <label htmlFor={`line-subtype-${lineIndex}`} className="block text-xs font-medium mb-2 dark:text-gray-200">Subtype</label>
          <ComboboxInput
            id={`line-subtype-${lineIndex}`}
            value={line.subtype || ''}
            onChange={(newValue) => {
              const updatedLine = { ...line, subtype: newValue || undefined }
              onUpdateLine(lineIndex, updatedLine)
            }}
            options={availableSubtypes}
            className="w-full p-2 lg:p-1 text-sm border rounded dark:bg-gray-600 dark:border-gray-500 dark:text-white touch-manipulation"
            placeholder="Optional"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
        
        <div>
          <label htmlFor={`line-zone-${lineIndex}`} className="block text-xs font-medium mb-2 dark:text-gray-200">Zone</label>
          <select
            id={`line-zone-${lineIndex}`}
            value={line.corresp}
            onChange={(e) => {
              e.stopPropagation()
              const updatedLine = { ...line, corresp: e.target.value }
              onUpdateLine(lineIndex, updatedLine)
            }}
            className="w-full p-2 lg:p-1 text-sm border rounded dark:bg-gray-600 dark:border-gray-500 dark:text-white touch-manipulation"
            onClick={(e) => e.stopPropagation()}
          >
            <option value="">None</option>
            {zones.map((zone, idx) => (
              <option key={zone.id} value={`#${zone.id}`}>
                #{idx + 1}
              </option>
            ))}
          </select>
        </div>
        
        <div>
          <label htmlFor={`line-number-${lineIndex}`} className="block text-xs font-medium mb-2 dark:text-gray-200">Line #</label>
          <input
            id={`line-number-${lineIndex}`}
            type="text"
            value={line.n}
            onChange={(e) => {
              e.stopPropagation()
              const updatedLine = { ...line, n: e.target.value }
              onUpdateLine(lineIndex, updatedLine)
            }}
            className="w-full p-2 lg:p-1 text-sm border rounded dark:bg-gray-600 dark:border-gray-500 dark:text-white touch-manipulation"
            placeholder="e.g. 1.1"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      </div>
      <div className="mt-4 pt-3 border-t dark:border-gray-600 flex justify-end">
        <button
          onClick={(e) => {
            e.stopPropagation()
            onDeleteLine(line)
          }}
          className="px-3 py-2 text-sm text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 touch-manipulation"
        >
          Delete Line
        </button>
      </div>
    </div>
  )
}
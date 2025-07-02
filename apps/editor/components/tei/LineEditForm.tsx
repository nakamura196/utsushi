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
      className="mt-3 p-3 bg-gray-50 rounded border border-gray-200"
      onClick={onClick}
    >
      <div className="mb-3">
        <label className="block text-xs font-medium mb-1">Text</label>
        <textarea
          value={line.text}
          onChange={(e) => {
            e.stopPropagation()
            const updatedLine = { ...line, text: e.target.value }
            onUpdateLine(lineIndex, updatedLine)
          }}
          className="w-full p-2 text-sm border rounded"
          rows={2}
          onClick={(e) => e.stopPropagation()}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium mb-1">Type</label>
          <ComboboxInput
            value={line.type}
            onChange={(newValue) => {
              const updatedLine = { ...line, type: newValue }
              onUpdateLine(lineIndex, updatedLine)
            }}
            options={availableTypes}
            className="w-full p-1 text-sm border rounded"
            placeholder="e.g. line, heading, paragraph"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
        
        <div>
          <label className="block text-xs font-medium mb-1">Subtype</label>
          <ComboboxInput
            value={line.subtype || ''}
            onChange={(newValue) => {
              const updatedLine = { ...line, subtype: newValue || undefined }
              onUpdateLine(lineIndex, updatedLine)
            }}
            options={availableSubtypes}
            className="w-full p-1 text-sm border rounded"
            placeholder="Optional"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
        
        <div>
          <label className="block text-xs font-medium mb-1">Zone</label>
          <select
            value={line.corresp}
            onChange={(e) => {
              e.stopPropagation()
              const updatedLine = { ...line, corresp: e.target.value }
              onUpdateLine(lineIndex, updatedLine)
            }}
            className="w-full p-1 text-sm border rounded"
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
          <label className="block text-xs font-medium mb-1">Line #</label>
          <input
            type="text"
            value={line.n}
            onChange={(e) => {
              e.stopPropagation()
              const updatedLine = { ...line, n: e.target.value }
              onUpdateLine(lineIndex, updatedLine)
            }}
            className="w-full p-1 text-sm border rounded"
            placeholder="e.g. 1.1"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      </div>
      <div className="mt-3 pt-3 border-t flex justify-end">
        <button
          onClick={(e) => {
            e.stopPropagation()
            onDeleteLine(line)
          }}
          className="text-xs text-red-600 hover:text-red-700"
        >
          Delete Line
        </button>
      </div>
    </div>
  )
}
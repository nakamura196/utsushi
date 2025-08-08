'use client'

import { useState, useRef } from 'react'
import { Rnd } from 'react-rnd'
import { TEIZone } from '@/types/tei'

interface ZoneEditorProps {
  zones: TEIZone[]
  imageWidth: number
  imageHeight: number
  viewerScale: number
  viewerOffset: { x: number; y: number }
  selectedZoneId: string | null
  onZoneUpdate: (zoneId: string, zone: Partial<TEIZone>) => void
  onZoneSelect: (zoneId: string | null) => void
  onZoneCreate: (zone: Omit<TEIZone, 'id'>) => void
  onZoneDelete: (zoneId: string) => void
}

export default function ZoneEditor({
  zones,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  imageWidth,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  imageHeight,
  viewerScale,
  viewerOffset,
  selectedZoneId,
  onZoneUpdate,
  onZoneSelect,
  onZoneCreate,
  onZoneDelete
}: ZoneEditorProps) {
  const [isCreating, setIsCreating] = useState(false)
  const [createStart, setCreateStart] = useState<{ x: number; y: number } | null>(null)
  const [createEnd, setCreateEnd] = useState<{ x: number; y: number } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const imageToViewerCoords = (x: number, y: number) => {
    return {
      x: x * viewerScale + viewerOffset.x,
      y: y * viewerScale + viewerOffset.y
    }
  }

  const viewerToImageCoords = (x: number, y: number) => {
    return {
      x: Math.round((x - viewerOffset.x) / viewerScale),
      y: Math.round((y - viewerOffset.y) / viewerScale)
    }
  }

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!isCreating || e.target !== containerRef.current) return
    
    const rect = containerRef.current.getBoundingClientRect()
    const viewerX = e.clientX - rect.left
    const viewerY = e.clientY - rect.top
    const imageCoords = viewerToImageCoords(viewerX, viewerY)
    
    setCreateStart(imageCoords)
    setCreateEnd(imageCoords)
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isCreating || !createStart) return
    
    const rect = containerRef.current!.getBoundingClientRect()
    const viewerX = e.clientX - rect.left
    const viewerY = e.clientY - rect.top
    const imageCoords = viewerToImageCoords(viewerX, viewerY)
    
    setCreateEnd(imageCoords)
  }

  const handleMouseUp = () => {
    if (!isCreating || !createStart || !createEnd) return
    
    const ulx = Math.min(createStart.x, createEnd.x)
    const uly = Math.min(createStart.y, createEnd.y)
    const lrx = Math.max(createStart.x, createEnd.x)
    const lry = Math.max(createStart.y, createEnd.y)
    
    if (lrx - ulx > 10 && lry - uly > 10) {
      onZoneCreate({ ulx, uly, lrx, lry })
    }
    
    setIsCreating(false)
    setCreateStart(null)
    setCreateEnd(null)
  }

  return (
    <div 
      ref={containerRef}
      className="absolute inset-0 overflow-hidden"
      style={{ cursor: isCreating ? 'crosshair' : 'default' }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Control buttons */}
      <div className="absolute top-2 lg:top-4 left-2 lg:left-4 z-20 flex flex-col sm:flex-row gap-2">
        <button
          onClick={() => setIsCreating(!isCreating)}
          className={`px-3 lg:px-4 py-2 rounded text-sm lg:text-base touch-manipulation cursor-pointer ${
            isCreating 
              ? 'bg-blue-600 text-white' 
              : 'bg-white text-gray-700 border border-gray-300'
          }`}
        >
          {isCreating ? 'Creating Zone...' : 'Create Zone'}
        </button>
        {selectedZoneId && (
          <button
            onClick={() => onZoneDelete(selectedZoneId)}
            className="px-3 lg:px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 text-sm lg:text-base touch-manipulation cursor-pointer"
          >
            Delete Zone
          </button>
        )}
      </div>

      {/* Zone creation preview */}
      {isCreating && createStart && createEnd && (
        <div
          className="absolute border-2 border-blue-500 bg-blue-200 bg-opacity-30"
          style={{
            left: imageToViewerCoords(Math.min(createStart.x, createEnd.x), 0).x,
            top: imageToViewerCoords(0, Math.min(createStart.y, createEnd.y)).y,
            width: Math.abs(createEnd.x - createStart.x) * viewerScale,
            height: Math.abs(createEnd.y - createStart.y) * viewerScale
          }}
        />
      )}

      {/* Existing zones */}
      {zones.map((zone) => {
        const viewerPos = imageToViewerCoords(zone.ulx, zone.uly)
        const width = (zone.lrx - zone.ulx) * viewerScale
        const height = (zone.lry - zone.uly) * viewerScale
        const isSelected = zone.id === selectedZoneId

        return (
          <Rnd
            key={zone.id}
            position={{ x: viewerPos.x, y: viewerPos.y }}
            size={{ width, height }}
            onDragStop={(e, d) => {
              const imageCoords = viewerToImageCoords(d.x, d.y)
              onZoneUpdate(zone.id, {
                ulx: imageCoords.x,
                uly: imageCoords.y,
                lrx: imageCoords.x + Math.round(width / viewerScale),
                lry: imageCoords.y + Math.round(height / viewerScale)
              })
            }}
            onResizeStop={(e, direction, ref, delta, position) => {
              const newWidth = parseInt(ref.style.width)
              const newHeight = parseInt(ref.style.height)
              const imageCoords = viewerToImageCoords(position.x, position.y)
              
              onZoneUpdate(zone.id, {
                ulx: imageCoords.x,
                uly: imageCoords.y,
                lrx: imageCoords.x + Math.round(newWidth / viewerScale),
                lry: imageCoords.y + Math.round(newHeight / viewerScale)
              })
            }}
            bounds="parent"
            className={`border-2 ${
              isSelected 
                ? 'border-blue-500 bg-blue-200' 
                : 'border-green-500 bg-green-200'
            } bg-opacity-30 hover:bg-opacity-50 cursor-move`}
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation()
              onZoneSelect(zone.id)
            }}
          >
            <div className="absolute -top-6 left-0 text-xs bg-white px-1 rounded">
              {zone.id}
            </div>
          </Rnd>
        )
      })}
    </div>
  )
}
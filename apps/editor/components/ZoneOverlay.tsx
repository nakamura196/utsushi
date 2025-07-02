'use client'

import { useEffect, useRef, useState } from 'react'
import { TEIZone } from '@/types/tei'

interface ZoneOverlayProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  viewer: any
  zones: TEIZone[]
  selectedZoneId: string | null
  onZoneSelect: (zoneId: string | null) => void
  onZoneUpdate: (zoneId: string, zone: Partial<TEIZone>) => void
  onZoneCreate: (zone: Omit<TEIZone, 'id'>) => void
  onZoneDelete: (zoneId: string) => void
}

export default function ZoneOverlay({
  viewer,
  zones,
  selectedZoneId,
  onZoneSelect,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onZoneUpdate,
  onZoneCreate,
  onZoneDelete
}: ZoneOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null)
  const [dragEnd, setDragEnd] = useState<{ x: number; y: number } | null>(null)
  const [, forceUpdate] = useState(0)

  useEffect(() => {
    if (!viewer || !overlayRef.current) return

    const overlay = overlayRef.current
    const updateOverlay = () => {
      if (!viewer.container) {
        return
      }
      const containerSize = viewer.container.getBoundingClientRect()
      overlay.style.width = containerSize.width + 'px'
      overlay.style.height = containerSize.height + 'px'
    }

    // Force update after a short delay to ensure viewer is ready
    setTimeout(() => {
      updateOverlay()
      forceUpdate(prev => prev + 1)
    }, 100)

    viewer.addHandler('open', () => {
      updateOverlay()
      forceUpdate(prev => prev + 1)
    })
    viewer.addHandler('resize', updateOverlay)
    viewer.addHandler('update-viewport', updateOverlay)
    
    updateOverlay()

    return () => {
      viewer.removeHandler('open', updateOverlay)
      viewer.removeHandler('resize', updateOverlay)
      viewer.removeHandler('update-viewport', updateOverlay)
    }
  }, [viewer])

  const imageToWindowCoords = (imageX: number, imageY: number) => {
    if (!viewer || !viewer.viewport) {
      return { x: 0, y: 0 }
    }
    try {
      // Get the current image from the viewer
      const tiledImage = viewer.world.getItemAt(0)
      if (!tiledImage) {
        return { x: 0, y: 0 }
      }
      
      // Convert pixel coordinates to viewport coordinates
      // OpenSeadragon's imageToViewportCoordinates expects coordinates in the image's coordinate system
      const viewportPoint = tiledImage.imageToViewportCoordinates(imageX, imageY)
      const windowPoint = viewer.viewport.viewportToWindowCoordinates(viewportPoint)
      
      return { x: windowPoint.x, y: windowPoint.y }
    } catch {
      return { x: 0, y: 0 }
    }
  }

  const windowToImageCoords = (windowX: number, windowY: number) => {
    if (!viewer || !viewer.viewport) {
      return { x: 0, y: 0 }
    }
    try {
      const tiledImage = viewer.world.getItemAt(0)
      if (!tiledImage) {
        return { x: 0, y: 0 }
      }
      
      const viewportPoint = viewer.viewport.windowToViewportCoordinates({ x: windowX, y: windowY })
      const imagePoint = tiledImage.viewportToImageCoordinates(viewportPoint)
      return { x: Math.round(imagePoint.x), y: Math.round(imagePoint.y) }
    } catch {
      return { x: 0, y: 0 }
    }
  }

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!isCreating) return
    
    const rect = overlayRef.current!.getBoundingClientRect()
    const windowX = e.clientX - rect.left
    const windowY = e.clientY - rect.top
    const imageCoords = windowToImageCoords(windowX, windowY)
    
    setDragStart(imageCoords)
    setDragEnd(imageCoords)
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isCreating || !dragStart) return
    
    const rect = overlayRef.current!.getBoundingClientRect()
    const windowX = e.clientX - rect.left
    const windowY = e.clientY - rect.top
    const imageCoords = windowToImageCoords(windowX, windowY)
    
    setDragEnd(imageCoords)
  }

  const handleMouseUp = () => {
    if (!isCreating || !dragStart || !dragEnd) return
    
    const ulx = Math.min(dragStart.x, dragEnd.x)
    const uly = Math.min(dragStart.y, dragEnd.y)
    const lrx = Math.max(dragStart.x, dragEnd.x)
    const lry = Math.max(dragStart.y, dragEnd.y)
    
    if (lrx - ulx > 10 && lry - uly > 10) {
      onZoneCreate({ ulx, uly, lrx, lry })
    }
    
    setIsCreating(false)
    setDragStart(null)
    setDragEnd(null)
  }

  const renderZone = (zone: TEIZone) => {
    const topLeft = imageToWindowCoords(zone.ulx, zone.uly)
    const bottomRight = imageToWindowCoords(zone.lrx, zone.lry)
    const width = bottomRight.x - topLeft.x
    const height = bottomRight.y - topLeft.y
    const isSelected = zone.id === selectedZoneId

    return (
      <div
        key={zone.id}
        className={`absolute border-2 ${
          isSelected 
            ? 'border-blue-500 bg-blue-200' 
            : 'border-green-500 bg-green-200'
        } bg-opacity-30 hover:bg-opacity-50 cursor-pointer z-20`}
        style={{
          left: topLeft.x + 'px',
          top: topLeft.y + 'px',
          width: width + 'px',
          height: height + 'px',
          pointerEvents: 'auto'
        }}
        onClick={(e) => {
          e.stopPropagation()
          onZoneSelect(zone.id)
        }}
      >
        <div className="absolute -top-6 left-0 text-xs bg-white px-1 rounded shadow z-30">
          {zone.id}
        </div>
      </div>
    )
  }

  const renderCreationPreview = () => {
    if (!dragStart || !dragEnd) return null
    
    const topLeft = imageToWindowCoords(
      Math.min(dragStart.x, dragEnd.x),
      Math.min(dragStart.y, dragEnd.y)
    )
    const bottomRight = imageToWindowCoords(
      Math.max(dragStart.x, dragEnd.x),
      Math.max(dragStart.y, dragEnd.y)
    )
    const width = bottomRight.x - topLeft.x
    const height = bottomRight.y - topLeft.y

    return (
      <div
        className="absolute border-2 border-blue-500 bg-blue-200 bg-opacity-30"
        style={{
          left: topLeft.x + 'px',
          top: topLeft.y + 'px',
          width: width + 'px',
          height: height + 'px'
        }}
      />
    )
  }

  return (
    <>
      <div className="absolute top-4 left-4 z-20 space-x-2">
        <button
          onClick={() => setIsCreating(!isCreating)}
          className={`px-4 py-2 rounded ${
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
            className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
          >
            Delete Zone
          </button>
        )}
      </div>
      
      <div
        ref={overlayRef}
        className="absolute top-0 left-0 pointer-events-none z-10"
        style={{ cursor: isCreating ? 'crosshair' : 'default' }}
      >
        <div 
          className="relative w-full h-full"
          style={{ pointerEvents: isCreating ? 'auto' : 'none' }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          {zones.map(zone => (
            <div key={zone.id} style={{ pointerEvents: 'auto' }}>
              {renderZone(zone)}
            </div>
          ))}
          {isCreating && renderCreationPreview()}
        </div>
      </div>
    </>
  )
}
'use client'

import { useState, useCallback, useEffect } from 'react'
import { TEIZone } from '@/types/tei'

interface DraggableZoneProps {
  zone: TEIZone
  viewer: any // eslint-disable-line @typescript-eslint/no-explicit-any
  isSelected: boolean
  onSelect: (zoneId: string) => void
  onUpdate: (zoneId: string, updates: Partial<TEIZone>) => void
}

export default function DraggableZone({ 
  zone, 
  viewer, 
  isSelected, 
  onSelect, 
  onUpdate 
}: DraggableZoneProps) {
  const [isDragging, setIsDragging] = useState(false)
  const [isResizing, setIsResizing] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0, zoneX: 0, zoneY: 0 })
  const [resizeStart, setResizeStart] = useState({ 
    x: 0, y: 0, 
    width: 0, height: 0,
    handle: ''
  })

  // Convert image coordinates to viewport coordinates
  const getViewportRect = useCallback(() => {
    if (!viewer) return null
    
    const tiledImage = viewer.world.getItemAt(0)
    if (!tiledImage) return null
    
    return tiledImage.imageToViewportRectangle(
      zone.ulx,
      zone.uly,
      zone.lrx - zone.ulx,
      zone.lry - zone.uly
    )
  }, [viewer, zone])

  // Convert viewport point to image coordinates
  const viewportToImage = useCallback((viewportPoint: { x: number, y: number }) => {
    if (!viewer) return { x: 0, y: 0 }
    
    const tiledImage = viewer.world.getItemAt(0)
    if (!tiledImage) return { x: 0, y: 0 }
    
    const imagePoint = tiledImage.viewportToImageCoordinates(viewportPoint)
    return {
      x: Math.round(imagePoint.x),
      y: Math.round(imagePoint.y)
    }
  }, [viewer])

  const handleMouseDown = (e: React.MouseEvent, type: 'drag' | 'resize', handle?: string) => {
    e.preventDefault()
    e.stopPropagation()
    
    const rect = getViewportRect()
    if (!rect) return
    
    if (type === 'drag') {
      setIsDragging(true)
      const containerRect = viewer.element.getBoundingClientRect()
      const viewportPoint = viewer.viewport.pointFromPixel({ 
        x: e.clientX - containerRect.left, 
        y: e.clientY - containerRect.top 
      })
      setDragStart({
        x: viewportPoint.x,
        y: viewportPoint.y,
        zoneX: rect.x,
        zoneY: rect.y
      })
    } else if (type === 'resize' && handle) {
      setIsResizing(true)
      const containerRect = viewer.element.getBoundingClientRect()
      const viewportPoint = viewer.viewport.pointFromPixel({ 
        x: e.clientX - containerRect.left, 
        y: e.clientY - containerRect.top 
      })
      setResizeStart({
        x: viewportPoint.x,
        y: viewportPoint.y,
        width: rect.width,
        height: rect.height,
        handle
      })
    }
    
    onSelect(zone.id)
  }

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!viewer) return
      
      const containerRect = viewer.element.getBoundingClientRect()
      const viewportMouse = viewer.viewport.pointFromPixel({ 
        x: e.clientX - containerRect.left, 
        y: e.clientY - containerRect.top 
      })
      
      if (isDragging) {
        const deltaX = viewportMouse.x - dragStart.x
        const deltaY = viewportMouse.y - dragStart.y
        
        const newX = dragStart.zoneX + deltaX
        const newY = dragStart.zoneY + deltaY
        
        const topLeft = viewportToImage({ x: newX, y: newY })
        const bottomRight = viewportToImage({ 
          x: newX + (zone.lrx - zone.ulx) / viewer.world.getItemAt(0).getContentSize().x,
          y: newY + (zone.lry - zone.uly) / viewer.world.getItemAt(0).getContentSize().y
        })
        
        onUpdate(zone.id, {
          ulx: topLeft.x,
          uly: topLeft.y,
          lrx: bottomRight.x,
          lry: bottomRight.y
        })
      } else if (isResizing) {
        const deltaX = viewportMouse.x - resizeStart.x
        const deltaY = viewportMouse.y - resizeStart.y
        
        const newRect = {
          x: zone.ulx,
          y: zone.uly,
          width: zone.lrx - zone.ulx,
          height: zone.lry - zone.uly
        }
        
        const tiledImage = viewer.world.getItemAt(0)
        const imageSize = tiledImage.getContentSize()
        
        switch(resizeStart.handle) {
          case 'se':
            newRect.width = (resizeStart.width + deltaX) * imageSize.x
            newRect.height = (resizeStart.height + deltaY) * imageSize.y
            break
          case 'sw':
            newRect.x = zone.ulx + deltaX * imageSize.x
            newRect.width = (resizeStart.width - deltaX) * imageSize.x
            newRect.height = (resizeStart.height + deltaY) * imageSize.y
            break
          case 'ne':
            newRect.y = zone.uly + deltaY * imageSize.y
            newRect.width = (resizeStart.width + deltaX) * imageSize.x
            newRect.height = (resizeStart.height - deltaY) * imageSize.y
            break
          case 'nw':
            newRect.x = zone.ulx + deltaX * imageSize.x
            newRect.y = zone.uly + deltaY * imageSize.y
            newRect.width = (resizeStart.width - deltaX) * imageSize.x
            newRect.height = (resizeStart.height - deltaY) * imageSize.y
            break
        }
        
        // Ensure minimum size
        if (newRect.width > 20 && newRect.height > 20) {
          onUpdate(zone.id, {
            ulx: Math.round(newRect.x),
            uly: Math.round(newRect.y),
            lrx: Math.round(newRect.x + newRect.width),
            lry: Math.round(newRect.y + newRect.height)
          })
        }
      }
    }
    
    const handleMouseUp = () => {
      setIsDragging(false)
      setIsResizing(false)
    }
    
    if (isDragging || isResizing) {
      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)
      
      return () => {
        document.removeEventListener('mousemove', handleMouseMove)
        document.removeEventListener('mouseup', handleMouseUp)
      }
    }
  }, [isDragging, isResizing, dragStart, resizeStart, zone, viewer, onUpdate, viewportToImage])

  const rect = getViewportRect()
  if (!rect || !viewer) return null

  // Convert viewport rect to window coordinates for display
  // Try to use the viewer's built-in method or calculate manually
  let topLeft, bottomRight
  
  try {
    // Try using viewer methods directly
    const viewportBounds = viewer.viewport.getBounds()
    const containerSize = viewer.viewport.getContainerSize()
    
    // Calculate scale from viewport to window
    const scale = containerSize.x / viewportBounds.width
    
    // Calculate window coordinates
    topLeft = {
      x: (rect.x - viewportBounds.x) * scale,
      y: (rect.y - viewportBounds.y) * scale
    }
    
    bottomRight = {
      x: (rect.x + rect.width - viewportBounds.x) * scale,
      y: (rect.y + rect.height - viewportBounds.y) * scale
    }
  } catch (error) {
    console.error('Error converting coordinates:', error)
    return null
  }
  
  const windowRect = {
    left: topLeft.x,
    top: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y
  }

  return (
    <div
      className="absolute"
      style={{
        left: `${windowRect.left}px`,
        top: `${windowRect.top}px`,
        width: `${windowRect.width}px`,
        height: `${windowRect.height}px`,
        border: isSelected ? '2px solid #3b82f6' : '2px solid #10b981',
        backgroundColor: isSelected ? 'rgba(59, 130, 246, 0.3)' : 'rgba(16, 185, 129, 0.3)',
        cursor: isDragging ? 'grabbing' : 'grab',
        pointerEvents: 'auto',
        zIndex: isSelected ? 20 : 10
      }}
      onMouseDown={(e) => handleMouseDown(e, 'drag')}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(zone.id)
      }}
    >
      {/* Zone ID label */}
      <div className="absolute -top-6 left-0 text-xs bg-white px-1 rounded shadow">
        {zone.id}
      </div>
      
      {/* Resize handles when selected */}
      {isSelected && (
        <>
          <div
            className="absolute w-3 h-3 bg-blue-600 border border-white cursor-nw-resize"
            style={{ top: '-6px', left: '-6px' }}
            onMouseDown={(e) => handleMouseDown(e, 'resize', 'nw')}
          />
          <div
            className="absolute w-3 h-3 bg-blue-600 border border-white cursor-ne-resize"
            style={{ top: '-6px', right: '-6px' }}
            onMouseDown={(e) => handleMouseDown(e, 'resize', 'ne')}
          />
          <div
            className="absolute w-3 h-3 bg-blue-600 border border-white cursor-sw-resize"
            style={{ bottom: '-6px', left: '-6px' }}
            onMouseDown={(e) => handleMouseDown(e, 'resize', 'sw')}
          />
          <div
            className="absolute w-3 h-3 bg-blue-600 border border-white cursor-se-resize"
            style={{ bottom: '-6px', right: '-6px' }}
            onMouseDown={(e) => handleMouseDown(e, 'resize', 'se')}
          />
        </>
      )}
    </div>
  )
}
'use client'

import { forwardRef } from 'react'

interface ImageViewerProps {
  isDrawingEnabled: boolean
  selectedZoneId: string | null
  hasImage: boolean
  onToggleDrawing: () => void
  onDeleteZone: () => void
}

export const ImageViewer = forwardRef<HTMLDivElement, ImageViewerProps>(
  ({ isDrawingEnabled, selectedZoneId, hasImage, onToggleDrawing, onDeleteZone }, ref) => {
    return (
      <div className="flex-1 bg-gray-100 relative">
        <div className="absolute top-4 right-4 z-20">
          <button
            onClick={onToggleDrawing}
            className={`block mb-4 px-6 py-3 rounded-lg font-medium shadow-lg ${
              isDrawingEnabled 
                ? 'bg-green-600 text-white hover:bg-green-700' 
                : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
            }`}
          >
            {isDrawingEnabled ? 'Stop Drawing' : 'Draw Rectangle'}
          </button>
          {selectedZoneId && (
            <button
              onClick={onDeleteZone}
              className="block px-6 py-3 bg-red-600 text-white rounded-lg font-medium shadow-lg hover:bg-red-700"
            >
              Delete Zone
            </button>
          )}
        </div>

        {hasImage ? (
          <div 
            ref={ref}
            className="w-full h-full bg-gray-200"
            style={{ position: 'relative' }}
          />
        ) : (
          <div className="flex items-center justify-center h-full bg-gray-100 text-gray-500">
            <p>No image available for this page</p>
          </div>
        )}
      </div>
    )
  }
)

ImageViewer.displayName = 'ImageViewer'
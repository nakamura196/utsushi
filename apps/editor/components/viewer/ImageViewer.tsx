'use client'

import { forwardRef } from 'react'
import { useTranslations } from 'next-intl'

interface ImageViewerProps {
  isDrawingEnabled: boolean
  selectedZoneId: string | null
  hasImage: boolean
  onToggleDrawing: () => void
  onDeleteZone: () => void
}

export const ImageViewer = forwardRef<HTMLDivElement, ImageViewerProps>(
  ({ isDrawingEnabled, selectedZoneId, hasImage, onToggleDrawing, onDeleteZone }, ref) => {
    const t = useTranslations('Editor')
    
    return (
      <div className="flex-1 bg-gray-100 dark:bg-gray-800 relative h-full">
        <div className="absolute top-2 lg:top-4 right-2 lg:right-4 z-20 flex flex-col gap-2">
          <button
            onClick={onToggleDrawing}
            className={`px-4 lg:px-6 py-2 lg:py-3 rounded-lg font-medium shadow-lg touch-manipulation text-sm lg:text-base cursor-pointer ${
              isDrawingEnabled 
                ? 'bg-green-600 text-white hover:bg-green-700' 
                : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600'
            }`}
          >
            {isDrawingEnabled ? (t('stopDrawing') || 'Stop Drawing') : (t('drawRectangle') || 'Draw Rectangle')}
          </button>
          {selectedZoneId && (
            <button
              onClick={onDeleteZone}
              className="px-4 lg:px-6 py-2 lg:py-3 bg-red-600 text-white rounded-lg font-medium shadow-lg hover:bg-red-700 touch-manipulation text-sm lg:text-base cursor-pointer"
            >
              {t('deleteZone') || 'Delete Zone'}
            </button>
          )}
        </div>

        {hasImage ? (
          <div 
            ref={ref}
            className="w-full h-full bg-gray-200 dark:bg-gray-700"
            style={{ position: 'relative' }}
          />
        ) : (
          <div className="flex items-center justify-center h-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 p-4">
            <div className="text-center">
              <p className="text-sm lg:text-base">{t('noImageAvailable') || 'No image available for this page'}</p>
            </div>
          </div>
        )}
      </div>
    )
  }
)

ImageViewer.displayName = 'ImageViewer'
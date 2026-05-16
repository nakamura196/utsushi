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
      <div className="flex-1 flex flex-col bg-gray-100 dark:bg-gray-800 h-full">
        <div className="bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700 px-3 lg:px-4 py-3 flex items-center space-x-2">
          <svg className="w-5 h-5 text-gray-600 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <h2 className="text-lg font-medium text-gray-900 dark:text-white">{t('pageImage')}</h2>
        </div>
        <div className="relative flex-1 min-h-0">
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
      </div>
    )
  }
)

ImageViewer.displayName = 'ImageViewer'
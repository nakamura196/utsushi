'use client'

import { forwardRef } from 'react'
import { useTranslations } from 'use-intl'

interface ImageViewerProps {
  isDrawingEnabled: boolean
  hasImage: boolean
}

export const ImageViewer = forwardRef<HTMLDivElement, ImageViewerProps>(
  ({ isDrawingEnabled, hasImage }, ref) => {
    const t = useTranslations('Editor')

    return (
      <div className="flex-1 flex flex-col bg-[var(--ds-surface-2)] h-full">
        <div className={`relative flex-1 min-h-0 ${
          isDrawingEnabled ? 'ring-2 ring-[var(--ds-ring)] ring-inset' : ''
        }`}>
        {isDrawingEnabled && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[var(--ds-primary)] text-white text-xs font-medium shadow-lg">
            {t('drawingHint')}
          </div>
        )}

        {hasImage ? (
          <div 
            ref={ref}
            className="w-full h-full bg-[var(--ds-surface-2)]"
            style={{ position: 'relative' }}
          />
        ) : (
          <div className="flex items-center justify-center h-full bg-[var(--ds-surface-2)] text-[var(--ds-fg-muted)] p-4">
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
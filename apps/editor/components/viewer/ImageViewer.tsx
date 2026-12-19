'use client'

import { forwardRef, type ReactNode } from 'react'
import { useTranslations } from 'use-intl'

interface ImageViewerProps {
  /** What is open, e.g. the file name; "Page Image" when omitted. */
  title?: ReactNode
  isDrawingEnabled: boolean
  hasImage: boolean
  /** Toggle region-drawing mode. When provided, a draw button shows in the
   *  header — adding regions is a spatial action, so it lives by the image. */
  onToggleDrawing?: () => void
  /** Delete the selected zone. When provided, a delete button shows in the
   *  header, enabled only while a zone is selected. */
  onDeleteZone?: () => void
  canDeleteZone?: boolean
  /** Page navigation shown in the header, beside the title (by the image, where the page turns). */
  pageNav?: ReactNode
}

export const ImageViewer = forwardRef<HTMLDivElement, ImageViewerProps>(
  ({ title, isDrawingEnabled, hasImage, onToggleDrawing, onDeleteZone, canDeleteZone, pageNav }, ref) => {
    const t = useTranslations('Editor')

    return (
      <div className="flex-1 flex flex-col bg-[var(--ds-surface-2)] h-full">
        <div className="bg-[var(--ds-bg)] shadow-sm border-b dark:border-[var(--ds-border)] px-3 lg:px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <svg className="w-5 h-5 text-[var(--ds-fg-muted)] flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <h2 className="min-w-0 flex items-center gap-1.5 text-sm font-medium text-[var(--ds-fg)]">{title ?? t('pageImage')}</h2>
            {pageNav}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {onDeleteZone && (
              <button
                onClick={onDeleteZone}
                disabled={!canDeleteZone}
                data-testid="delete-region-button"
                className="text-xs px-2 py-1 rounded border transition-colors cursor-pointer border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-950 disabled:border-[var(--ds-border)] disabled:text-[var(--ds-fg-muted)] disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                {t('deleteRegion')}
              </button>
            )}
            {onToggleDrawing && (
              <button
                onClick={onToggleDrawing}
                data-testid="add-region-button"
                className={`text-xs px-2 py-1 rounded border transition-colors cursor-pointer flex-shrink-0 ${
                  isDrawingEnabled
                    ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                    : 'bg-[var(--ds-primary)] text-[var(--ds-primary-fg)] border-[var(--ds-primary)] hover:bg-[var(--ds-primary-hover)]'
                }`}
              >
                {isDrawingEnabled ? t('stopDrawing') : `+ ${t('addRegion')}`}
              </button>
            )}
          </div>
        </div>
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
'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, ScanText } from 'lucide-react'
import { TEIZone, TEILine } from '@/types/tei'

interface ZonesSectionProps {
  zones: TEIZone[]
  lines: TEILine[]
  selectedZoneId: string | null
  isDrawingEnabled: boolean
  hasDocument: boolean
  onZoneSelect: (zoneId: string) => void
  onZoneDelete: (zoneId: string) => void
  onAddRegion: () => void
  onZoneHover?: (zoneId: string | null) => void
  /** Run OCR on a single zone and fill its corresponding line. */
  onRunZoneOcr?: (zoneId: string) => void
  /** Open the full-page OCR dialog. */
  onOpenPageOcr?: () => void
  /** Id of the zone currently being OCR'd (shows a spinner, disables buttons). */
  ocrBusyZoneId?: string | null
}

export function ZonesSection({
  zones,
  lines,
  selectedZoneId,
  isDrawingEnabled,
  hasDocument,
  onZoneSelect,
  onZoneDelete,
  onAddRegion,
  onZoneHover,
  onRunZoneOcr,
  onOpenPageOcr,
  ocrBusyZoneId,
}: ZonesSectionProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const t = useTranslations('Editor')

  // Auto-scroll to selected zone
  useEffect(() => {
    if (selectedZoneId && scrollContainerRef.current) {
      const selectedElement = scrollContainerRef.current.querySelector(`[data-zone-id="${selectedZoneId}"]`)
      if (selectedElement) {
        selectedElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }
    }
  }, [selectedZoneId])

  return (
    <div className="h-full flex flex-col">
      {/* Header — flush, matching the text and image panels */}
      <div className="bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700 px-3 lg:px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <svg className="w-5 h-5 text-gray-600 dark:text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
            </svg>
            <h2 className="text-lg font-medium text-gray-900 dark:text-white truncate">{t('zones')}</h2>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {onOpenPageOcr && (
              <button
                onClick={onOpenPageOcr}
                disabled={!hasDocument}
                title={t('ocr.pageTitle')}
                data-testid="page-ocr-button"
                className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
              >
                <ScanText className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{t('ocr.page')}</span>
              </button>
            )}
            <button
              onClick={onAddRegion}
              className={`text-xs px-2 py-1 rounded border transition-colors cursor-pointer ${
                isDrawingEnabled
                  ? 'bg-green-600 text-white border-green-600 hover:bg-green-700'
                  : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}
            >
              {isDrawingEnabled ? t('stopDrawing') : `+ ${t('addRegion')}`}
            </button>
          </div>
        </div>
      </div>

      {/* Zone list */}
      <div className="flex-1 overflow-y-auto p-3 lg:p-4" ref={scrollContainerRef}>
        {zones.length > 0 ? (
          <div className="space-y-2">
            {zones.map((zone, index) => (
              <div
                key={zone.id}
                data-zone-id={zone.id}
                className={`p-3 lg:p-3 rounded-md cursor-pointer transition-all touch-manipulation ${
                  selectedZoneId === zone.id
                    ? 'bg-blue-50 dark:bg-blue-900/30 border-2 border-blue-400 shadow-sm'
                    : 'bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 hover:border-gray-300 dark:hover:border-gray-500 hover:shadow-sm'
                }`}
                onClick={() => onZoneSelect(zone.id)}
                onMouseEnter={() => onZoneHover?.(zone.id)}
                onMouseLeave={() => onZoneHover?.(null)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm text-gray-700 dark:text-gray-300">#{index + 1}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {t('zoneLineCount', {
                        count: lines.filter(line => line.corresp === `#${zone.id}`).length,
                      })}
                    </span>
                    {onRunZoneOcr && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          onRunZoneOcr(zone.id)
                        }}
                        disabled={!!ocrBusyZoneId}
                        title={t('ocr.zoneTitle')}
                        data-testid="zone-ocr-button"
                        className="p-1 -m-1 text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 rounded cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {ocrBusyZoneId === zone.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ScanText className="w-4 h-4" />
                        )}
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        onZoneDelete(zone.id)
                      }}
                      title={t('deleteZone')}
                      className="p-1 -m-1 text-gray-400 hover:text-red-600 dark:hover:text-red-400 rounded cursor-pointer transition-colors"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-6 lg:py-8">
            <svg className="w-10 h-10 lg:w-12 lg:h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
            </svg>
            {hasDocument ? (
              <>
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">{t('noZonesYet')}</p>
                <p className="text-xs text-gray-400 dark:text-gray-500">{t('drawToCreateZones')}</p>
              </>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">{t('loadDocumentFirst')}</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

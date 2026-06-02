'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, ScanText, SlidersHorizontal } from 'lucide-react'
import { TEIZone, TEILine } from '@/types/tei'
import { OcrEngineDialog } from '@/components/ocr/OcrEngineDialog'
import type { OcrEngineMeta } from '@/lib/ocr/types'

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
  /** OCR engine selection — shared by per-zone and full-page OCR. */
  ocrEngines?: OcrEngineMeta[]
  ocrEngineId?: string
  onOcrEngineChange?: (id: string) => void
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
  ocrEngines,
  ocrEngineId,
  onOcrEngineChange,
}: ZonesSectionProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const t = useTranslations('Editor')
  const [engineDialogOpen, setEngineDialogOpen] = useState(false)
  const ocrAvailable =
    !!ocrEngines && ocrEngines.length > 0 && !!ocrEngineId && !!onOcrEngineChange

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
      <div className="bg-[var(--ds-bg)] shadow-sm border-b border-[var(--ds-border)] px-3 lg:px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <svg className="w-5 h-5 text-[var(--ds-fg-muted)] flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
            </svg>
            <h2 className="text-lg font-medium text-[var(--ds-fg)] truncate">{t('zones')}</h2>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {onOpenPageOcr && (
              <button
                onClick={onOpenPageOcr}
                disabled={!hasDocument}
                title={t('ocr.pageTitle')}
                data-testid="page-ocr-button"
                className="text-xs px-2 py-1 rounded border border-[var(--ds-border)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
              >
                <ScanText className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{t('ocr.page')}</span>
              </button>
            )}
            {ocrAvailable && (
              <button
                onClick={() => setEngineDialogOpen(true)}
                disabled={!!ocrBusyZoneId}
                title={t('ocr.engineTitle')}
                aria-label={t('ocr.engineTitle')}
                data-testid="ocr-engine-button"
                className="text-xs px-2 py-1 rounded border border-[var(--ds-border)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={onAddRegion}
              className={`text-xs px-2 py-1 rounded border transition-colors cursor-pointer ${
                isDrawingEnabled
                  ? 'bg-[var(--ds-primary)] text-[var(--ds-primary-fg)] border-[var(--ds-primary)] hover:bg-[var(--ds-primary-hover)]'
                  : 'border-[var(--ds-border)] text-[var(--ds-fg)] hover:bg-[var(--ds-surface-2)]'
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
                    ? 'bg-[var(--ds-surface-2)] border-2 border-[var(--ds-primary)] shadow-sm'
                    : 'bg-[var(--ds-surface)] border border-[var(--ds-border)] hover:border-[var(--ds-primary)] hover:shadow-sm'
                }`}
                onClick={() => onZoneSelect(zone.id)}
                onMouseEnter={() => onZoneHover?.(zone.id)}
                onMouseLeave={() => onZoneHover?.(null)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm text-[var(--ds-fg)]">#{index + 1}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[var(--ds-fg-muted)]">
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
                        className="p-1 -m-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-primary)] rounded cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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
                      className="p-1 -m-1 text-[var(--ds-fg-muted)] hover:text-red-600 dark:hover:text-red-400 rounded cursor-pointer transition-colors"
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
            <svg className="w-10 h-10 lg:w-12 lg:h-12 text-[var(--ds-fg-muted)] mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
            </svg>
            {hasDocument ? (
              <>
                <p className="text-sm text-[var(--ds-fg-muted)] mb-1">{t('noZonesYet')}</p>
                <p className="text-xs text-[var(--ds-fg-muted)]">{t('drawToCreateZones')}</p>
              </>
            ) : (
              <p className="text-sm text-[var(--ds-fg-muted)]">{t('loadDocumentFirst')}</p>
            )}
          </div>
        )}
      </div>

      {ocrAvailable && (
        <OcrEngineDialog
          open={engineDialogOpen}
          onClose={() => setEngineDialogOpen(false)}
          engines={ocrEngines!}
          engineId={ocrEngineId!}
          onChange={onOcrEngineChange!}
        />
      )}
    </div>
  )
}

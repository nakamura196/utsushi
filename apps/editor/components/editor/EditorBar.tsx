import type { ReactNode } from 'react'
import { CornerDownLeft, Redo2, Undo2 } from 'lucide-react'
import { useTranslations } from 'use-intl'

interface EditorBarProps {
  /** Regions of the page that have no text yet. */
  untranscribed: number
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  onAddLine: () => void
  /** What is open, and where in it. */
  file: ReactNode
  pageNav?: ReactNode
  isDrawing: boolean
  onToggleDrawing: () => void
  onDeleteZone: () => void
  canDeleteZone: boolean
}

const iconButton =
  'p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer'

/** One bar over the text and the image. It does not depend on their widths. In a narrow window it is two rows,
 *  the file over the page turning in the middle; without room for that, the file and the regions at the right.
 *  In a very narrow one it wraps rather than hiding anything. */
export function EditorBar({
  untranscribed,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onAddLine,
  file,
  pageNav,
  isDrawing,
  onToggleDrawing,
  onDeleteZone,
  canDeleteZone,
}: EditorBarProps) {
  const t = useTranslations('Editor')
  return (
    <div data-testid="editor-bar" className="@container flex-none border-b border-[var(--ds-border)] bg-[var(--ds-bg)] shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3 py-2 @min-[23rem]:@max-[46rem]:grid @min-[23rem]:@max-[34rem]:grid-cols-[auto_minmax(0,1fr)] @min-[34rem]:@max-[46rem]:grid-cols-[1fr_minmax(0,auto)_1fr]">
        <div className="flex @max-[46rem]:flex-wrap items-center gap-1.5">
          <button type="button" onClick={onUndo} disabled={!canUndo} title={t('undo')} aria-label={t('undo')} data-testid="undo-button" className={iconButton}>
            <Undo2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={onRedo} disabled={!canRedo} title={t('redo')} aria-label={t('redo')} data-testid="redo-button" className={iconButton}>
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onAddLine}
            className="px-2 py-1 text-xs bg-[var(--ds-primary)] hover:bg-[var(--ds-primary-hover)] text-white rounded-md transition-colors flex items-center gap-1 whitespace-nowrap touch-manipulation cursor-pointer"
          >
            <CornerDownLeft aria-hidden className="w-3.5 h-3.5" />
            {t('addLine')}
          </button>
          {untranscribed > 0 && (
            <span
              title={t('unlinkedZonesHint')}
              className="rounded-full bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 text-xs font-medium px-2 py-0.5 whitespace-nowrap"
            >
              {t('unlinkedZones', { count: untranscribed })}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 min-w-0 @min-[23rem]:@max-[34rem]:contents @min-[34rem]:@max-[46rem]:flex-col @min-[34rem]:@max-[46rem]:flex-nowrap">
          <h2 className="min-w-0 flex items-center gap-1.5 text-sm font-medium text-[var(--ds-fg)] @min-[23rem]:@max-[46rem]:max-w-full @min-[23rem]:@max-[34rem]:justify-self-end">{file}</h2>
          {pageNav}
        </div>
        <div className="flex items-center justify-end gap-2 @max-[23rem]:ml-auto">
          <button
            type="button"
            onClick={onDeleteZone}
            disabled={!canDeleteZone}
            title={t('deleteRegion')}
            aria-label={t('deleteRegion')}
            data-testid="delete-region-button"
            className="text-xs px-2 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-950 disabled:border-[var(--ds-border)] disabled:text-[var(--ds-fg-muted)] disabled:cursor-not-allowed disabled:hover:bg-transparent"
          >
            <span className="@max-[46rem]:hidden">{t('deleteRegion')}</span>
            <span className="@min-[46rem]:hidden">{t('deleteRegionShort')}</span>
          </button>
          <button
            type="button"
            onClick={onToggleDrawing}
            title={isDrawing ? t('stopDrawing') : t('addRegion')}
            data-testid="add-region-button"
            className={`text-xs px-2 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer ${
              isDrawing
                ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                : 'bg-[var(--ds-primary)] text-[var(--ds-primary-fg)] border-[var(--ds-primary)] hover:bg-[var(--ds-primary-hover)]'
            }`}
          >
            {isDrawing ? (
              t('stopDrawing')
            ) : (
              <>
                <span className="@max-[46rem]:hidden">{`+ ${t('addRegion')}`}</span>
                <span className="@min-[46rem]:hidden">{`+ ${t('addRegionShort')}`}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

import type { ReactNode } from 'react'
import { Redo2, Undo2 } from 'lucide-react'
import { useTranslations } from 'use-intl'

interface EditorBarProps {
  /** Regions of the page that have no text yet. */
  untranscribed: number
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  /** What is open, and where in it. */
  file: ReactNode
  /** The status of the book, between the file and the page turning. */
  status?: ReactNode
  pageNav?: ReactNode
  isDrawing: boolean
  onToggleDrawing: () => void
  onDeleteZone: () => void
  canDeleteZone: boolean
}

const iconButton =
  'px-1.5 py-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors rounded-md hover:bg-[var(--ds-surface-2)] cursor-pointer'

// White on blue marks what is selected, as in the left menu, so the buttons here are outlined.
const outlined = 'border-[var(--ds-primary)] text-[var(--ds-primary)] hover:bg-blue-50 dark:hover:bg-blue-950'

/** One bar over the text and the image. It does not depend on their widths. As the window gets narrower these give
 *  way in turn: the space around the status, the numbers of the other books, the folder and ".xml" of the file with
 *  the word "page", the assignee, the status. In a narrow window it is two rows, the file over the page turning in the
 *  middle and the regions one over the other at the right. In a very narrow one it wraps rather than hiding anything. */
export function EditorBar({
  untranscribed,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  file,
  status,
  pageNav,
  isDrawing,
  onToggleDrawing,
  onDeleteZone,
  canDeleteZone,
}: EditorBarProps) {
  const t = useTranslations('Editor')
  return (
    <div data-testid="editor-bar" className="@container flex-none border-b border-[var(--ds-border)] bg-[var(--ds-bg)] shadow-sm">
      <div className="flex flex-wrap @min-[46rem]:flex-nowrap items-center justify-between gap-x-4 @max-[25rem]:gap-x-2 gap-y-1.5 px-3 py-2 @min-[21.5rem]:@max-[46rem]:grid @min-[21.5rem]:@max-[25rem]:grid-cols-[min-content_minmax(0,1fr)_auto] @min-[25rem]:@max-[46rem]:grid-cols-[1fr_minmax(0,auto)_1fr]">
        <div className="flex @max-[46rem]:flex-wrap items-center gap-1.5 min-w-18">
          <button type="button" onClick={onUndo} disabled={!canUndo} title={t('undo')} aria-label={t('undo')} data-testid="undo-button" className={iconButton}>
            <Undo2 className="w-5 h-5" />
          </button>
          <button type="button" onClick={onRedo} disabled={!canRedo} title={t('redo')} aria-label={t('redo')} data-testid="redo-button" className={iconButton}>
            <Redo2 className="w-5 h-5" />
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
        <div className="flex flex-wrap @min-[46rem]:flex-nowrap items-center justify-center gap-x-8 @max-[66rem]:gap-x-3 gap-y-2 min-w-0 @min-[21.5rem]:@max-[46rem]:flex-col @min-[21.5rem]:@max-[46rem]:flex-nowrap">
          <div className="flex items-center justify-center gap-x-8 @max-[66rem]:gap-x-3 min-w-0 max-w-full">
            <h2 className="min-w-0 flex items-center gap-1.5 text-sm font-medium text-[var(--ds-fg)]">{file}</h2>
            {status}
          </div>
          {pageNav}
        </div>
        <div className="flex items-center @min-[21.5rem]:@max-[46rem]:flex-col @min-[21.5rem]:@max-[46rem]:items-end justify-end gap-2 @max-[21.5rem]:ml-auto">
          {/* Only while a region is selected; its place stays free, so that nothing moves. */}
          <button
            type="button"
            onClick={onDeleteZone}
            disabled={!canDeleteZone}
            title={t('deleteRegion')}
            data-testid="delete-region-button"
            className="text-xs px-2 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-950 disabled:invisible"
          >
            {t('deleteRegionShort')}
          </button>
          <button
            type="button"
            onClick={onToggleDrawing}
            title={isDrawing ? t('stopDrawing') : t('addRegion')}
            data-testid="add-region-button"
            className={`text-xs px-2 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer ${
              isDrawing
                ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                : outlined
            }`}
          >
            {isDrawing ? t('stopDrawingShort') : t('addRegionShort')}
          </button>
        </div>
      </div>
    </div>
  )
}

import { useTranslations } from 'use-intl'
import { Download, ExternalLink, FileUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadXMLForm } from './LoadXMLForm'
import type { Dropped } from '@/lib/open-dropped'

interface FilePanelProps {
  /** Name of the document open now; null when there is none. */
  fileName: string | null
  /** Its page on GitHub, when it came from there. */
  gitHubUrl?: string
  onDownload: () => void
  /** Save to a chosen place on GitHub; only for signed-in users. */
  onSaveAs?: () => void
  onOpen: (file: Dropped) => void
  /** Put another XML in place of the open GitHub file's text; only for a file that has a place to be saved to. */
  onReplace?: (file: Dropped) => void
}

/** The document as a file: take it out, or open another one. */
export function FilePanel({ fileName, gitHubUrl, onDownload, onSaveAs, onOpen, onReplace }: FilePanelProps) {
  const t = useTranslations('Editor')
  const tf = useTranslations('Editor.filePanel')

  return (
    <div className="h-full overflow-y-auto p-4 flex flex-col gap-6 bg-[var(--ds-bg)]" data-testid="file-panel">
      {fileName !== null && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-[var(--ds-fg)]">{tf('current')}</h2>
          <div className="text-sm">
            <p className="text-[var(--ds-fg)] break-all">{fileName}</p>
            {gitHubUrl && (
              <a href={gitHubUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-[var(--ds-primary)] hover:underline">
                <ExternalLink aria-hidden className="w-3.5 h-3.5" />
                {tf('viewOnGitHub')}
              </a>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onDownload} data-testid="download-xml">
              <Download aria-hidden className="w-4 h-4 mr-2" />
              {t('downloadXML')}
            </Button>
            {onSaveAs && (
              <Button variant="outline" onClick={onSaveAs} data-testid="save-as">
                <FileUp aria-hidden className="w-4 h-4 mr-2" />
                {t('saveToGitHub')}
              </Button>
            )}
          </div>
        </section>
      )}
      {onReplace && (
        <section className="flex flex-col gap-3 border-t border-[var(--ds-border)] pt-5" data-testid="replace-xml">
          <h2 className="text-lg font-medium text-[var(--ds-fg)]">{tf('replace')}</h2>
          <p className="text-sm text-[var(--ds-fg-muted)]">{tf('replaceHint')}</p>
          <LoadXMLForm xmlOnly onOpen={onReplace} />
        </section>
      )}
      <section className={`flex flex-col gap-3 ${fileName === null ? '' : 'border-t border-[var(--ds-border)] pt-5'}`}>
        <h2 className="text-lg font-medium text-[var(--ds-fg)]">{fileName === null ? tf('open') : tf('openAnother')}</h2>
        <LoadXMLForm onOpen={onOpen} />
      </section>
    </div>
  )
}

import { useRef, useState, type ChangeEvent } from 'react'
import { useTranslations } from 'use-intl'
import { BookOpen, FileArchive, FolderOpen, Loader2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isFolderPickerSupported, openFolderBundle, openZipBundle } from '@/lib/bundle'
import { teiProblem, type Dropped } from '@/lib/open-dropped'

// The English one is the bundled OCR sample, so it can be used to try OCR.
const SAMPLES = [
  { key: 'japanese', url: '/samples/sample-tei.xml', name: 'sample-tei.xml' },
  { key: 'english', url: '/samples/ocr-sample/tei.xml', name: 'ocr-sample.xml' },
] as const

const cardClass =
  'p-3 border border-[var(--ds-border)] rounded-lg transition-colors cursor-pointer enabled:hover:bg-[var(--ds-surface)] disabled:opacity-50 disabled:cursor-not-allowed'

/** The ways to open a document: a file, a folder or .zip with images, a sample, pasted XML.
 *  What is chosen opens at once, as a dropped file does. */
export function LoadXMLForm({ onOpen, xmlOnly = false }: {
  onOpen: (file: Dropped) => void
  /** One XML file or pasted XML, without the folders and the samples. */
  xmlOnly?: boolean
}) {
  const t = useTranslations('LoadXML')
  const [xmlText, setXmlText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const zipInputRef = useRef<HTMLInputElement>(null)
  const folderSupported = isFolderPickerSupported()

  const open = async (read: () => Promise<Dropped>, failure = t('errorLoading')) => {
    setError(null)
    setBusy(true)
    try {
      const file = await read()
      const problem = file.kind === 'xml' ? teiProblem(file.content) : null
      if (problem) setError(t(problem))
      else onOpen(file)
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return // the picker was cancelled
      if ((e as Error)?.message === 'NO_TEI_XML') {
        setError(t('noTEIInBundle'))
      } else {
        console.error('Error opening the file:', e)
        setError(failure)
      }
    } finally {
      setBusy(false)
    }
  }

  const picked = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // so that the same file can be chosen again
    return file
  }

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <p role="alert" className="p-3 text-sm bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".xml"
        className="hidden"
        data-testid={xmlOnly ? 'replace-file-input' : 'xml-file-input'}
        onChange={(e) => {
          const file = picked(e)
          if (file) void open(async () => ({ kind: 'xml', content: await file.text(), fileName: file.name }))
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => fileInputRef.current?.click()}
        className="w-full p-4 border-2 border-dashed border-[var(--ds-border)] rounded-lg transition-colors cursor-pointer hover:bg-[var(--ds-surface)] flex flex-col items-center gap-2"
      >
        {busy ? (
          <Loader2 aria-hidden className="w-8 h-8 animate-spin text-[var(--ds-fg-muted)]" />
        ) : (
          <Upload aria-hidden className="w-8 h-8 text-[var(--ds-fg-muted)]" />
        )}
        <span className="text-sm font-medium">{t('chooseFile')}</span>
        <span className="text-xs text-[var(--ds-fg-muted)]">{t('uploadDescription')}</span>
      </button>

      {!xmlOnly && (<>
      <div>
        <h3 className="text-sm font-medium mb-2">{t('loadBundle')}</h3>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={!folderSupported || busy}
            onClick={() => void open(async () => ({ kind: 'bundle', bundle: await openFolderBundle() }))}
            className={cardClass}
          >
            <FolderOpen aria-hidden className="w-5 h-5 mx-auto mb-1 text-[var(--ds-fg-muted)]" />
            <span className="block text-sm font-medium">{t('openFolder')}</span>
            <span className="block text-xs text-[var(--ds-fg-muted)] mt-1">
              {folderSupported ? t('openFolderDesc') : t('folderNotSupported')}
            </span>
          </button>
          <button type="button" disabled={busy} onClick={() => zipInputRef.current?.click()} className={cardClass}>
            <FileArchive aria-hidden className="w-5 h-5 mx-auto mb-1 text-[var(--ds-fg-muted)]" />
            <span className="block text-sm font-medium">{t('openZip')}</span>
            <span className="block text-xs text-[var(--ds-fg-muted)] mt-1">{t('openZipDesc')}</span>
          </button>
        </div>
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip"
          className="hidden"
          onChange={(e) => {
            const file = picked(e)
            if (file) void open(async () => ({ kind: 'bundle', bundle: await openZipBundle(file) }))
          }}
        />
      </div>

      <div>
        <h3 className="text-sm font-medium mb-2">{t('loadSample')}</h3>
        <div className="grid grid-cols-2 gap-3">
          {SAMPLES.map(({ key, url, name }) => (
            <button
              key={key}
              type="button"
              disabled={busy}
              className={cardClass}
              onClick={() =>
                void open(async () => {
                  const response = await fetch(url)
                  if (!response.ok) throw new Error(`${response.status} ${url}`)
                  return { kind: 'xml', content: await response.text(), fileName: name }
                }, t('errorLoadingSample'))
              }
            >
              <BookOpen aria-hidden className="w-5 h-5 mx-auto mb-1 text-[var(--ds-fg-muted)]" />
              <span className="block text-sm font-medium">{t(`${key}Sample`)}</span>
              <span className="block text-xs text-[var(--ds-fg-muted)] mt-1">{t(`${key}SampleDesc`)}</span>
            </button>
          ))}
        </div>
      </div>
      </>)}

      <label className="flex flex-col gap-2 text-sm font-medium">
        {t('pasteXML')}
        <textarea
          value={xmlText}
          onChange={(e) => {
            setXmlText(e.target.value)
            setError(null)
          }}
          placeholder={t('xmlPlaceholder')}
          className="w-full h-32 p-3 font-normal border border-[var(--ds-border)] rounded-lg bg-[var(--ds-bg)] resize-y focus:outline-none focus:ring-2 focus:ring-[var(--ds-ring)]"
        />
      </label>
      <div>
        <Button
          variant="outline"
          disabled={busy || !xmlText.trim()}
          onClick={() => void open(async () => ({ kind: 'xml', content: xmlText.trim(), fileName: 'document.xml' }))}
        >
          {t('openPasted')}
        </Button>
      </div>
    </div>
  )
}

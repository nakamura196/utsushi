'use client'

import { useState, useRef, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Loader2, Upload, FileText, BookOpen, FolderOpen, FileArchive } from 'lucide-react'
import {
  isFolderPickerSupported,
  openFolderBundle,
  openZipBundle,
  type Bundle,
} from '@/lib/bundle'

interface LoadXMLDialogProps {
  open: boolean
  onClose: () => void
  onLoad: (content: string, fileName?: string) => void
  onLoadBundle?: (bundle: Bundle) => void
}

export function LoadXMLDialog({ open, onClose, onLoad, onLoadBundle }: LoadXMLDialogProps) {
  const t = useTranslations('LoadXML')
  const [xmlText, setXmlText] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const zipInputRef = useRef<HTMLInputElement>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [selectedSample, setSelectedSample] = useState<'japanese' | 'english' | null>(null)
  const [folderSupported, setFolderSupported] = useState(false)

  // Resolve File System Access API support on the client to avoid a
  // server/client hydration mismatch.
  useEffect(() => {
    setFolderSupported(isFolderPickerSupported())
  }, [])

  const handleBundleError = (err: unknown) => {
    const e = err as Error
    if (e?.name === 'AbortError') return // user cancelled the picker
    if (e?.message === 'NO_TEI_XML') {
      setError(t('noTEIInBundle'))
    } else {
      console.error('Error loading bundle:', err)
      setError(t('errorLoading'))
    }
  }

  const handleOpenFolder = async () => {
    setError(null)
    setIsLoading(true)
    try {
      const bundle = await openFolderBundle()
      onLoadBundle?.(bundle)
      handleClose()
    } catch (err) {
      handleBundleError(err)
    } finally {
      setIsLoading(false)
    }
  }

  const handleZipSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setIsLoading(true)
    try {
      const bundle = await openZipBundle(file)
      onLoadBundle?.(bundle)
      handleClose()
    } catch (err) {
      handleBundleError(err)
    } finally {
      setIsLoading(false)
    }
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setSelectedFile(file)
      setXmlText('')
      setSelectedSample(null)
      setError(null)
    }
  }

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setXmlText(e.target.value)
    setSelectedFile(null)
    setSelectedSample(null)
    setError(null)
  }

  const handleSampleSelect = async (sample: 'japanese' | 'english') => {
    setSelectedSample(sample)
    setSelectedFile(null)
    setXmlText('')
    setError(null)
  }

  const handleLoad = async () => {
    setIsLoading(true)
    setError(null)

    try {
      let content = ''
      let fileName = undefined

      if (selectedFile) {
        content = await selectedFile.text()
        fileName = selectedFile.name
      } else if (xmlText.trim()) {
        content = xmlText.trim()
      } else if (selectedSample) {
        // Load sample file. The "english" option now serves the bundled OCR
        // sample (zones with empty lines) so it can be used to try OCR.
        const samplePath =
          selectedSample === 'japanese'
            ? { url: '/samples/sample-tei.xml', name: 'sample-tei.xml' }
            : { url: '/samples/ocr-sample/tei.xml', name: 'ocr-sample.xml' }
        try {
          const response = await fetch(samplePath.url)
          if (!response.ok) throw new Error('Failed to load sample')
          content = await response.text()
          fileName = samplePath.name
        } catch {
          setError(t('errorLoadingSample') || 'Failed to load sample file')
          setIsLoading(false)
          return
        }
      } else {
        setError(t('noContentError') || 'Please upload a file or paste XML content')
        setIsLoading(false)
        return
      }

      // Basic XML validation
      const parser = new DOMParser()
      const doc = parser.parseFromString(content, 'text/xml')
      const parserError = doc.querySelector('parsererror')
      
      if (parserError) {
        setError(t('invalidXML') || 'Invalid XML format. Please check your content.')
        setIsLoading(false)
        return
      }

      // Check if it's a TEI document
      if (!doc.querySelector('TEI')) {
        setError(t('notTEIDocument') || 'The file does not appear to be a TEI document.')
        setIsLoading(false)
        return
      }

      onLoad(content, fileName)
      handleClose()
    } catch (error) {
      console.error('Error loading XML:', error)
      setError(t('errorLoading') || 'An error occurred while loading the file.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleClose = () => {
    setXmlText('')
    setSelectedFile(null)
    setSelectedSample(null)
    setError(null)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-[600px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-4">
          {/* Bundle Section — a folder or .zip holding tei.xml + images/ */}
          <div>
            <label className="block text-sm font-medium mb-2">
              {t('loadBundle')}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={handleOpenFolder}
                disabled={!folderSupported || isLoading}
                className="p-3 border border-[var(--ds-border)] rounded-lg transition-colors enabled:hover:border-[var(--ds-border)] dark:enabled:hover:border-[var(--ds-border)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <FolderOpen className="w-5 h-5 mx-auto mb-1 text-[var(--ds-fg-muted)]" />
                <p className="text-sm font-medium">{t('openFolder')}</p>
                <p className="text-xs text-[var(--ds-fg-muted)] mt-1">
                  {folderSupported ? t('openFolderDesc') : t('folderNotSupported')}
                </p>
              </button>
              <button
                onClick={() => zipInputRef.current?.click()}
                disabled={isLoading}
                className="p-3 border border-[var(--ds-border)] rounded-lg transition-colors enabled:hover:border-[var(--ds-border)] dark:enabled:hover:border-[var(--ds-border)] disabled:opacity-50 cursor-pointer"
              >
                <FileArchive className="w-5 h-5 mx-auto mb-1 text-[var(--ds-fg-muted)]" />
                <p className="text-sm font-medium">{t('openZip')}</p>
                <p className="text-xs text-[var(--ds-fg-muted)] mt-1">
                  {t('openZipDesc')}
                </p>
              </button>
            </div>
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip"
              onChange={handleZipSelect}
              className="hidden"
            />
          </div>

          <div className="flex items-center gap-4">
            <div className="flex-1 h-px bg-[var(--ds-surface-2)]" />
            <span className="text-sm text-[var(--ds-fg-muted)]">{t('or')}</span>
            <div className="flex-1 h-px bg-[var(--ds-surface-2)]" />
          </div>

          {/* File Upload Section */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xml"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full p-4 border-2 border-dashed border-[var(--ds-border)] rounded-lg hover:border-[var(--ds-border)] dark:hover:border-[var(--ds-border)] transition-colors cursor-pointer"
            >
              <div className="flex flex-col items-center gap-2">
                <Upload className="w-8 h-8 text-[var(--ds-fg-muted)]" />
                <p className="text-sm font-medium">
                  {selectedFile ? selectedFile.name : t('clickToUpload')}
                </p>
                <p className="text-xs text-[var(--ds-fg-muted)]">
                  {t('uploadDescription')}
                </p>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex-1 h-px bg-[var(--ds-surface-2)]" />
            <span className="text-sm text-[var(--ds-fg-muted)]">{t('or')}</span>
            <div className="flex-1 h-px bg-[var(--ds-surface-2)]" />
          </div>

          {/* Sample Files Section */}
          <div>
            <label className="block text-sm font-medium mb-2">
              {t('loadSample')}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => handleSampleSelect('japanese')}
                className={`p-3 border rounded-lg transition-colors cursor-pointer ${
                  selectedSample === 'japanese'
                    ? 'border-[var(--ds-primary)] bg-[var(--ds-surface)] dark:bg-[var(--ds-surface)]'
                    : 'border-[var(--ds-border)] hover:border-[var(--ds-border)] dark:hover:border-[var(--ds-border)]'
                }`}
              >
                <BookOpen className="w-5 h-5 mx-auto mb-1 text-[var(--ds-fg-muted)]" />
                <p className="text-sm font-medium">{t('japaneseSample')}</p>
                <p className="text-xs text-[var(--ds-fg-muted)] mt-1">
                  {t('japaneseSampleDesc')}
                </p>
              </button>
              <button
                onClick={() => handleSampleSelect('english')}
                className={`p-3 border rounded-lg transition-colors cursor-pointer ${
                  selectedSample === 'english'
                    ? 'border-[var(--ds-primary)] bg-[var(--ds-surface)] dark:bg-[var(--ds-surface)]'
                    : 'border-[var(--ds-border)] hover:border-[var(--ds-border)] dark:hover:border-[var(--ds-border)]'
                }`}
              >
                <BookOpen className="w-5 h-5 mx-auto mb-1 text-[var(--ds-fg-muted)]" />
                <p className="text-sm font-medium">{t('englishSample')}</p>
                <p className="text-xs text-[var(--ds-fg-muted)] mt-1">
                  {t('englishSampleDesc')}
                </p>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex-1 h-px bg-[var(--ds-surface-2)]" />
            <span className="text-sm text-[var(--ds-fg-muted)]">{t('or')}</span>
            <div className="flex-1 h-px bg-[var(--ds-surface-2)]" />
          </div>

          {/* Text Input Section */}
          <div>
            <label className="block text-sm font-medium mb-2">
              {t('pasteXML')}
            </label>
            <textarea
              value={xmlText}
              onChange={handleTextChange}
              placeholder={t('xmlPlaceholder') || 'Paste your TEI/XML content here...'}
              className="w-full h-48 p-3 border border-[var(--ds-border)] rounded-lg bg-[var(--ds-bg)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--ds-ring)]"
            />
          </div>

          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
              <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            </div>
          )}

          <div className="flex justify-end gap-3">
            <Button
              variant="outline"
              onClick={handleClose}
              disabled={isLoading}
            >
              {t('cancel')}
            </Button>
            <Button
              onClick={handleLoad}
              disabled={isLoading || (!selectedFile && !xmlText.trim() && !selectedSample)}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('loading')}
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4 mr-2" />
                  {t('load')}
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
'use client'

import { useTranslations } from 'next-intl'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { FileInput, FilePlus } from 'lucide-react'

interface LoadOptionsDialogProps {
  open: boolean
  onClose: () => void
  onOverwrite: () => void
  onLoadAsNew: () => void
  currentFilePath?: string
}

export function LoadOptionsDialog({ 
  open, 
  onClose, 
  onOverwrite, 
  onLoadAsNew,
  currentFilePath 
}: LoadOptionsDialogProps) {
  const t = useTranslations('LoadOptions')

  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {t('description')}
          </p>

          {currentFilePath && (
            <div className="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                {t('currentFile')}
              </p>
              <p className="text-sm font-mono text-gray-700 dark:text-gray-300">
                {currentFilePath}
              </p>
            </div>
          )}

          <div className="space-y-3">
            <button
              onClick={onOverwrite}
              className="w-full p-4 text-left border border-gray-200 dark:border-gray-700 rounded-lg hover:border-blue-500 dark:hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors group cursor-pointer"
            >
              <div className="flex items-start gap-3">
                <FileInput className="w-5 h-5 mt-0.5 text-blue-600 dark:text-blue-400" />
                <div className="flex-1">
                  <h3 className="font-medium text-gray-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                    {t('overwrite.title')}
                  </h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                    {t('overwrite.description')}
                  </p>
                </div>
              </div>
            </button>

            <button
              onClick={onLoadAsNew}
              className="w-full p-4 text-left border border-gray-200 dark:border-gray-700 rounded-lg hover:border-green-500 dark:hover:border-green-500 hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors group cursor-pointer"
            >
              <div className="flex items-start gap-3">
                <FilePlus className="w-5 h-5 mt-0.5 text-green-600 dark:text-green-400" />
                <div className="flex-1">
                  <h3 className="font-medium text-gray-900 dark:text-white group-hover:text-green-600 dark:group-hover:text-green-400">
                    {t('loadAsNew.title')}
                  </h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                    {t('loadAsNew.description')}
                  </p>
                </div>
              </div>
            </button>
          </div>

          <div className="flex justify-end">
            <Button
              variant="outline"
              onClick={onClose}
            >
              {t('cancel')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
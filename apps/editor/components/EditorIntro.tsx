'use client'

import { useState, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { X, Info } from 'lucide-react'

const DISMISS_KEY = 'tei-editor-intro-dismissed'

/**
 * A one-time, dismissible banner explaining how the editor's three panels
 * relate. Dismissal is remembered in localStorage, so it appears only until
 * the user closes it.
 */
export function EditorIntro() {
  const t = useTranslations('Editor')
  const [show, setShow] = useState(false)

  // Read the dismissal flag on the client to avoid a hydration mismatch.
  useEffect(() => {
    setShow(localStorage.getItem(DISMISS_KEY) !== '1')
  }, [])

  if (!show) return null

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // localStorage unavailable (private mode etc.) — just hide for now.
    }
    setShow(false)
  }

  return (
    <div className="flex items-start gap-3 bg-blue-50 dark:bg-blue-900/20 border-b border-blue-200 dark:border-blue-800 px-3 lg:px-4 py-2.5 text-sm">
      <Info className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600 dark:text-blue-300" />
      <p className="flex-1 text-blue-900 dark:text-blue-100">{t('introText')}</p>
      <button
        onClick={dismiss}
        aria-label={t('dismiss')}
        title={t('dismiss')}
        className="flex-shrink-0 text-blue-500 hover:text-blue-700 dark:text-blue-300 dark:hover:text-blue-100 rounded cursor-pointer transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}

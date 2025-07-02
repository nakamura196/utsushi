'use client'

import { useTranslations } from 'next-intl'
import { Link } from '@/src/i18n/navigation'
import { SimpleHeader } from '@/components/layout/SimpleHeader'

export default function HelpPage() {
  const t = useTranslations('HelpPage')

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <SimpleHeader />
      
      <main className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-4">
            {t('title')}
          </h1>
          <p className="text-xl text-gray-600 dark:text-gray-400">
            {t('subtitle')}
          </p>
        </div>

        {/* Getting Started */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
            {t('sections.gettingStarted.title')}
          </h2>
          <div className="space-y-6">
            {[1, 2, 3].map((num) => (
              <div key={num} className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                  {num}. {t(`sections.gettingStarted.steps.${num}.title`)}
                </h3>
                <p className="text-gray-600 dark:text-gray-400">
                  {t(`sections.gettingStarted.steps.${num}.description`)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Editor Features */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
            {t('sections.editorFeatures.title')}
          </h2>
          <div className="grid md:grid-cols-3 gap-6">
            {['lineManagement', 'zoneMapping', 'metadata'].map((feature) => (
              <div key={feature} className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                  {t(`sections.editorFeatures.features.${feature}.title`)}
                </h3>
                <p className="text-gray-600 dark:text-gray-400">
                  {t(`sections.editorFeatures.features.${feature}.description`)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Image Viewer */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
            {t('sections.imageViewer.title')}
          </h2>
          <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm">
            <ul className="space-y-3">
              {['zoom', 'pan', 'rotate', 'fullscreen'].map((control) => (
                <li key={control} className="flex items-start">
                  <span className="text-blue-500 mr-2">•</span>
                  <span className="text-gray-600 dark:text-gray-400">
                    {t(`sections.imageViewer.controls.${control}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* GitHub Integration */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
            {t('sections.github.title')}
          </h2>
          <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm">
            <ul className="space-y-3">
              {['signin', 'browse', 'save'].map((step) => (
                <li key={step} className="flex items-start">
                  <span className="text-blue-500 mr-2">•</span>
                  <span className="text-gray-600 dark:text-gray-400">
                    {t(`sections.github.steps.${step}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Keyboard Shortcuts */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
            {t('sections.keyboard.title')}
          </h2>
          <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm">
            <ul className="space-y-3">
              {['save', 'escape', 'delete'].map((shortcut) => (
                <li key={shortcut} className="flex items-start">
                  <span className="text-gray-600 dark:text-gray-400">
                    {t(`sections.keyboard.shortcuts.${shortcut}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Tips */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
            {t('sections.tips.title')}
          </h2>
          <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm">
            <ul className="space-y-3">
              {[1, 2, 3, 4].map((num) => (
                <li key={num} className="flex items-start">
                  <span className="text-blue-500 mr-2">•</span>
                  <span className="text-gray-600 dark:text-gray-400">
                    {t(`sections.tips.items.${num}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link
            href="/"
            className="px-6 py-3 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors text-center"
          >
            {t('backToHome')}
          </Link>
          <Link
            href="/editor"
            className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-center"
          >
            {t('openEditor')}
          </Link>
        </div>
      </main>
    </div>
  )
}
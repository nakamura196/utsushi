'use client'

import { useTranslations } from 'next-intl'
import { Link } from '@/src/i18n/navigation'
import { SimpleHeader } from '@/components/layout/SimpleHeader'

export default function HelpPage() {
  const t = useTranslations('HelpPage')

  return (
    <div className="min-h-screen bg-[var(--ds-surface)]">
      <SimpleHeader />
      
      <main className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-[var(--ds-fg)] mb-4">
            {t('title')}
          </h1>
          <p className="text-xl text-[var(--ds-fg-muted)]">
            {t('subtitle')}
          </p>
        </div>

        {/* Getting Started */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-[var(--ds-fg)] mb-6">
            {t('sections.gettingStarted.title')}
          </h2>
          <div className="space-y-6">
            {[1, 2, 3].map((num) => (
              <div key={num} className="bg-[var(--ds-bg)] p-6 rounded-lg shadow-sm">
                <h3 className="text-lg font-semibold text-[var(--ds-fg)] mb-2">
                  {num}. {t(`sections.gettingStarted.steps.${num}.title`)}
                </h3>
                <p className="text-[var(--ds-fg-muted)]">
                  {t(`sections.gettingStarted.steps.${num}.description`)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Editor Features */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-[var(--ds-fg)] mb-6">
            {t('sections.editorFeatures.title')}
          </h2>
          <div className="grid md:grid-cols-3 gap-6">
            {['lineManagement', 'zoneMapping', 'metadata'].map((feature) => (
              <div key={feature} className="bg-[var(--ds-bg)] p-6 rounded-lg shadow-sm">
                <h3 className="text-lg font-semibold text-[var(--ds-fg)] mb-2">
                  {t(`sections.editorFeatures.features.${feature}.title`)}
                </h3>
                <p className="text-[var(--ds-fg-muted)]">
                  {t(`sections.editorFeatures.features.${feature}.description`)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Image Viewer */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-[var(--ds-fg)] mb-6">
            {t('sections.imageViewer.title')}
          </h2>
          <div className="bg-[var(--ds-bg)] p-6 rounded-lg shadow-sm">
            <ul className="space-y-3">
              {['zoom', 'pan', 'rotate', 'fullscreen'].map((control) => (
                <li key={control} className="flex items-start">
                  <span className="text-[var(--ds-primary)] mr-2">•</span>
                  <span className="text-[var(--ds-fg-muted)]">
                    {t(`sections.imageViewer.controls.${control}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* GitHub Integration */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-[var(--ds-fg)] mb-6">
            {t('sections.github.title')}
          </h2>
          <div className="bg-[var(--ds-bg)] p-6 rounded-lg shadow-sm">
            <ul className="space-y-3">
              {['signin', 'browse', 'save'].map((step) => (
                <li key={step} className="flex items-start">
                  <span className="text-[var(--ds-primary)] mr-2">•</span>
                  <span className="text-[var(--ds-fg-muted)]">
                    {t(`sections.github.steps.${step}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Keyboard Shortcuts */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-[var(--ds-fg)] mb-6">
            {t('sections.keyboard.title')}
          </h2>
          <div className="bg-[var(--ds-bg)] p-6 rounded-lg shadow-sm">
            <ul className="space-y-3">
              {['save', 'escape', 'delete'].map((shortcut) => (
                <li key={shortcut} className="flex items-start">
                  <span className="text-[var(--ds-fg-muted)]">
                    {t(`sections.keyboard.shortcuts.${shortcut}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Tips */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-[var(--ds-fg)] mb-6">
            {t('sections.tips.title')}
          </h2>
          <div className="bg-[var(--ds-bg)] p-6 rounded-lg shadow-sm">
            <ul className="space-y-3">
              {[1, 2, 3, 4].map((num) => (
                <li key={num} className="flex items-start">
                  <span className="text-[var(--ds-primary)] mr-2">•</span>
                  <span className="text-[var(--ds-fg-muted)]">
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
            className="px-6 py-3 bg-[var(--ds-surface-2)] text-[var(--ds-fg)] rounded-lg hover:bg-[var(--ds-surface-2)] dark:hover:bg-[var(--ds-surface-2)] transition-colors text-center"
          >
            {t('backToHome')}
          </Link>
          <Link
            href="/editor"
            className="px-6 py-3 bg-[var(--ds-primary)] text-white rounded-lg hover:bg-[var(--ds-primary-hover)] transition-colors text-center"
          >
            {t('openEditor')}
          </Link>
        </div>
      </main>
    </div>
  )
}
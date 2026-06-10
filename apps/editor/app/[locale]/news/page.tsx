'use client'

import { useLocale, useTranslations } from 'next-intl'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { NEWS } from '@/content/news'

export default function NewsPage() {
  const t = useTranslations('NewsPage')
  const locale = useLocale() === 'ja' ? 'ja' : 'en'

  return (
    <div className="min-h-screen bg-[var(--ds-surface)]">
      <SimpleHeader />

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-[var(--ds-fg)] mb-4">{t('title')}</h1>
          <p className="text-xl text-[var(--ds-fg-muted)]">{t('subtitle')}</p>
        </div>

        <div className="space-y-10">
          {NEWS.map((entry) => (
            <article key={entry.id} className="bg-[var(--ds-bg)] p-6 rounded-lg shadow-sm">
              <time dateTime={entry.date} className="text-sm text-[var(--ds-fg-muted)]">
                {entry.date}
              </time>
              <h2 className="mt-1 mb-3 text-xl font-semibold text-[var(--ds-fg)]">
                {entry.title[locale]}
              </h2>
              {entry.body[locale].map((paragraph, i) => (
                <p key={i} className="my-2 leading-relaxed text-[var(--ds-fg-muted)]">
                  {paragraph}
                </p>
              ))}
              {entry.image && (
                // eslint-disable-next-line @next/next/no-img-element -- animated demo GIF; next/image adds nothing here
                <img
                  src={entry.image.src}
                  alt={entry.image.alt[locale]}
                  className="mt-4 rounded-lg border border-[var(--ds-border)] shadow-sm w-full"
                />
              )}
            </article>
          ))}
        </div>
      </main>
    </div>
  )
}

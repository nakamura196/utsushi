import { Fragment, useEffect } from 'react'
import { useParams } from 'react-router'
import { useLocale, useTranslations } from 'use-intl'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { Footer } from '@/components/layout/Footer'
import PageContainer from '@/components/layout/PageContainer'
import { NEWS } from '@/content/news'
import { Link } from '@/src/i18n/navigation'

// Make http(s) URLs in a paragraph clickable; everything else stays text.
function linkify(text: string) {
  return text.split(/(https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'*+,;=%]+[A-Za-z0-9\-_~/#=])/g).map((part, i) =>
    i % 2 === 1 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline text-[var(--ds-accent,inherit)]">
        {part}
      </a>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  )
}

export default function NewsDetailPage() {
  const t = useTranslations('NewsPage')
  const locale = useLocale() === 'ja' ? 'ja' : 'en'
  const { id } = useParams()
  const entries = [...NEWS].sort((a, b) => b.date.localeCompare(a.date))
  const index = entries.findIndex((e) => e.id === id)
  const entry = index >= 0 ? entries[index] : undefined
  // The list is newest first, so "newer" is the previous index.
  const newer = index > 0 ? entries[index - 1] : undefined
  const older = index >= 0 ? entries[index + 1] : undefined

  useEffect(() => {
    if (entry) document.title = entry.title[locale]
  }, [entry, locale])

  return (
    <div className="flex min-h-screen flex-col bg-[var(--ds-bg)]">
      <SimpleHeader />

      <main className="flex-1">
        <PageContainer width="text">
          {entry ? (
            <article>
              <time dateTime={entry.date} className="text-sm text-[var(--ds-fg-muted)]">
                {entry.date}
              </time>
              <h1 className="mt-1 mb-3 text-2xl font-bold text-[var(--ds-fg)]">{entry.title[locale]}</h1>
              {entry.body[locale].map((paragraph, i) => (
                <p key={i} className="my-2 leading-relaxed text-[var(--ds-fg-muted)] break-words">
                  {linkify(paragraph)}
                </p>
              ))}
              {entry.image && (
                <img
                  src={entry.image.src}
                  alt={entry.image.alt[locale]}
                  className="mt-4 rounded-lg border border-[var(--ds-border)] shadow-sm w-full"
                />
              )}
            </article>
          ) : (
            <div data-testid="news-not-found">
              <h1 className="text-2xl font-bold text-[var(--ds-fg)] mb-2">{t('notFoundTitle')}</h1>
              <p className="text-[var(--ds-fg-muted)]">{t('notFoundBody')}</p>
            </div>
          )}

          <nav className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label={t('title')}>
            <Link href="/news" className="underline text-[var(--ds-fg)]">
              {t('backToList')}
            </Link>
            <div className="flex gap-4">
              {older && (
                <Link href={`/news/${older.id}`} rel="prev" className="underline text-[var(--ds-fg)]">
                  {t('older')}
                </Link>
              )}
              {newer && (
                <Link href={`/news/${newer.id}`} rel="next" className="underline text-[var(--ds-fg)]">
                  {t('newer')}
                </Link>
              )}
            </div>
          </nav>
        </PageContainer>
      </main>
      <Footer />
    </div>
  )
}

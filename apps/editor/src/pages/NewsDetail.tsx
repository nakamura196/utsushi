import { Fragment, useEffect } from 'react'
import { useParams } from 'react-router'
import { useLocale, useTranslations } from 'use-intl'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { Footer } from '@/components/layout/Footer'
import { NewsArticle, PageTitle } from '@nakamura196/react-ui'
import PageContainer from '@/components/layout/PageContainer'
import { NEWS } from '@/content/news'
import { Link } from '@/src/i18n/navigation'

// Make http(s) URLs in a paragraph clickable; everything else stays text.
function linkify(text: string) {
  return text.split(/(https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'*+,;=%]+[A-Za-z0-9\-_~/#=])/g).map((part, i) =>
    i % 2 === 1 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-[var(--ds-primary)] underline [overflow-wrap:anywhere]">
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
            <NewsArticle
              LinkComponent={Link}
              date={entry.date}
              title={entry.title[locale]}
              back={{ href: '/news', label: t('backToList') }}
              older={older && { href: `/news/${older.id}`, label: t('older') }}
              newer={newer && { href: `/news/${newer.id}`, label: t('newer') }}
            >
              {entry.body[locale].map((paragraph, i) => (
                <p key={i} className="break-words">
                  {linkify(paragraph)}
                </p>
              ))}
              {entry.image && (
                <img
                  src={entry.image.src}
                  alt={entry.image.alt[locale]}
                  className="w-full rounded-lg border border-[var(--ds-border)]"
                />
              )}
            </NewsArticle>
          ) : (
            <div data-testid="news-not-found">
              <PageTitle
                LinkComponent={Link}
                back={{ href: '/news', label: t('backToList') }}
                title={t('notFoundTitle')}
              />
              <p className="text-[var(--ds-fg-muted)]">{t('notFoundBody')}</p>
            </div>
          )}
        </PageContainer>
      </main>
      <Footer />
    </div>
  )
}

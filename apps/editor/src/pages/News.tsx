import { useLocale, useTranslations } from 'use-intl'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { NEWS } from '@/content/news'
import { Link } from '@/src/i18n/navigation'

const EXCERPT_LENGTH = 90

function excerpt(text: string): string {
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH)}…` : text
}

export default function NewsPage() {
  const t = useTranslations('NewsPage')
  const locale = useLocale() === 'ja' ? 'ja' : 'en'
  // Newest first, whatever order the entries are written in.
  const entries = [...NEWS].sort((a, b) => b.date.localeCompare(a.date))

  return (
    <div className="min-h-screen bg-[var(--ds-surface)]">
      <SimpleHeader />

      <main className="container mx-auto px-4 py-8 max-w-3xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-[var(--ds-fg)] mb-4">{t('title')}</h1>
          <p className="text-xl text-[var(--ds-fg-muted)]">{t('subtitle')}</p>
        </div>

        <ul className="space-y-4 list-none p-0" data-testid="news-list">
          {entries.map((entry) => (
            <li key={entry.id} className="bg-[var(--ds-bg)] p-5 rounded-lg shadow-sm">
              <time dateTime={entry.date} className="text-sm text-[var(--ds-fg-muted)]">
                {entry.date}
              </time>
              <h2 className="mt-1 text-lg font-semibold text-[var(--ds-fg)]">
                <Link href={`/news/${entry.id}`} className="hover:underline">
                  {entry.title[locale]}
                </Link>
              </h2>
              {entry.body[locale][0] && (
                <p className="mt-2 leading-relaxed text-[var(--ds-fg-muted)]">
                  {excerpt(entry.body[locale][0])}
                </p>
              )}
            </li>
          ))}
        </ul>
      </main>
    </div>
  )
}

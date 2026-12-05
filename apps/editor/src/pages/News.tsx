// /news: every announcement, newest first, one row each (date + title), linking to /news/:id.
// The frame, title and list are the LDAS Design System's, as on Kasane and on this app's /docs.
import { useLocale, useTranslations } from 'use-intl'
import { NewsList, PageTitle } from '@nakamura196/react-ui'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { Footer } from '@/components/layout/Footer'
import PageContainer from '@/components/layout/PageContainer'
import { NEWS } from '@/content/news'
import { Link } from '@/src/i18n/navigation'

export default function NewsPage() {
  const t = useTranslations('NewsPage')
  const locale = useLocale() === 'ja' ? 'ja' : 'en'
  // Newest first, whatever order the entries are written in.
  const entries = [...NEWS].sort((a, b) => b.date.localeCompare(a.date))

  return (
    <div className="flex min-h-screen flex-col bg-[var(--ds-bg)]">
      <SimpleHeader />
      <main className="flex-1">
        <PageContainer width="text" toc={false}>
          <PageTitle title={t('title')} lead={t('subtitle')} />
          <div data-testid="news-list">
            <NewsList
              LinkComponent={Link}
              items={entries.map((e) => ({ date: e.date, title: e.title[locale], href: `/news/${e.id}` }))}
            />
          </div>
        </PageContainer>
      </main>
      <Footer />
    </div>
  )
}

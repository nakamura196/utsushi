// /docs, /docs/<topic>, /docs/modes/<id>, /docs/modes/<id>/<topic>
// The text is Markdown under content/docs/ (lib/docs.ts); the menu, the frame and the right-hand
// "On this page" column are the same as on Kasane and Awase (components/layout/PageContainer.tsx).

import { Fragment, useEffect, type MouseEvent } from 'react'
import { useLocation, useParams } from 'react-router'
import { useLocale, useTranslations } from 'use-intl'
import { MarkdownContent, PageTitle, Prose } from '@nakamura196/react-ui'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { Footer } from '@/components/layout/Footer'
import PageContainer from '@/components/layout/PageContainer'
import { DocsSelect, DocsSidebar } from '@/components/docs/DocsMenu'
import { Link, useRouter } from '@/src/i18n/navigation'
import { MODE_CATALOG } from '@/lib/editor-modes-catalog'
import {
  commonTopics,
  docsPath,
  documentedModes,
  modeTopics,
  routeOf,
  splitTables,
  type DocLocale,
  type DocTopic,
} from '@/lib/docs'

// Typography for the Markdown (the same classes as Awase's MarkdownPage).
const docClass = [
  'max-sm:prose-base',
  'prose-h1:text-3xl prose-h2:text-xl sm:prose-h2:text-[1.375rem] prose-h3:text-lg',
  'prose-h2:mt-12 prose-h2:pb-2 prose-h2:border-b prose-h2:border-[var(--ds-border)]',
  'prose-h3:mt-8',
  'prose-a:[overflow-wrap:anywhere]',
  'prose-li:marker:text-[var(--ds-fg-muted)]',
  'prose-hr:border-[var(--ds-border)]',
  'prose-pre:text-sm prose-pre:bg-[var(--ds-surface-2)] prose-pre:text-[var(--ds-fg)]',
  'prose-code:text-[var(--ds-fg)] prose-code:before:content-none prose-code:after:content-none',
  'prose-code:bg-[var(--ds-surface-2)] prose-code:px-1 prose-code:rounded prose-code:font-normal prose-code:[overflow-wrap:anywhere]',
  'prose-table:text-sm prose-th:text-[var(--ds-fg)] prose-td:text-[var(--ds-fg-muted)]',
].join(' ')

const cardClass = 'rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg)] p-5'
const linkClass = 'text-[var(--ds-primary)] hover:underline'

/** A line `![caption](/guide/x.mp4)` or `![caption](https://youtu.be/<id>)` becomes a video:
 *  Markdown has no syntax for one. */
const VIDEO_LINE = /^!\[([^\]]*)\]\((\/guide\/[^)\s]+\.mp4|https:\/\/youtu\.be\/[\w-]{11})\)$/m
const YOUTUBE = 'https://youtu.be/'
const videoClass = 'my-6 w-full rounded-lg border border-[var(--ds-border)]'

function Video({ src, caption }: { src: string; caption: string }) {
  if (!src.startsWith(YOUTUBE)) {
    return <video controls playsInline preload="metadata" src={src} aria-label={caption} className={videoClass} />
  }
  // YouTube refuses to play (error 153) unless it is told which site embeds it, hence the referrer policy.
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${src.slice(YOUTUBE.length)}`}
      title={caption}
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
      allow="encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      className={`${videoClass} aspect-video`}
    />
  )
}

/** The text of a table cell; `code` is the only markup used in cells. */
const cellText = (cell: string) => cell.split(/`([^`]+)`/).map((s, i) => (i % 2 ? <code key={i}>{s}</code> : s))

function DocTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <Prose className={`${docClass} my-6 overflow-x-auto`}>
      <table>
        <thead>
          <tr>
            {head.map((c, i) => (
              <th key={i} scope="col">
                {cellText(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{cellText(c)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Prose>
  )
}

export function TopicBody({ content }: { content: string }) {
  // Split on the capture groups: text, caption, src, text, …
  const parts = content.split(new RegExp(VIDEO_LINE, 'gm'))
  return parts.map((part, i) => {
    if (i % 3 === 1) return <Video key={i} src={parts[i + 1]} caption={part} />
    if (i % 3 === 2) return <Fragment key={i} />
    return (
      <Fragment key={i}>
        {splitTables(part).map((b, j) =>
          b.kind === 'text' ? (
            <MarkdownContent key={j} content={b.text} className={docClass} />
          ) : (
            <DocTable key={j} head={b.head} rows={b.rows} />
          ),
        )}
      </Fragment>
    )
  })
}

function Topic({ topic }: { topic: DocTopic }) {
  const router = useRouter()
  // Links to other documentation pages are written without the language (`/docs/github`): go there inside the app.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const a = (e.target as HTMLElement).closest('a')
    const href = a?.getAttribute('href')
    if (!a || !href || !/^\/docs(\/|$)/.test(href)) return
    e.preventDefault()
    router.push(href)
  }
  return (
    <div onClick={onClick} lang={topic.locale}>
      <TopicBody content={topic.content} />
    </div>
  )
}

function Overview({ locale }: { locale: DocLocale }) {
  const t = useTranslations('Docs')
  const tModes = useTranslations('Modes')
  return (
    <>
    <PageTitle title={t('title')} lead={t('subtitle')} />
    <Prose className="max-sm:prose-base">

      <h2 className="mt-12 border-b border-[var(--ds-border)] pb-2 text-xl text-[var(--ds-fg)] sm:text-[1.375rem]">{t('common')}</h2>
      <p className="text-[var(--ds-fg-muted)]">{t('commonIntro')}</p>
      <ul className="not-prose space-y-2">
        {commonTopics(locale).map((topic) => (
          <li key={topic.slug}>
            <Link href={docsPath.topic(topic.slug)} className={linkClass}>
              {topic.title}
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-12 border-b border-[var(--ds-border)] pb-2 text-xl text-[var(--ds-fg)] sm:text-[1.375rem]">{t('modes')}</h2>
      <p className="text-[var(--ds-fg-muted)]">{t('modesIntro')}</p>
      <div className="not-prose grid gap-4 sm:grid-cols-1">
        {documentedModes().map((id) => {
          const entry = MODE_CATALOG.find((m) => m.id === id)
          const Icon = entry?.icon
          return (
            <section key={id} className={cardClass} data-testid={`docs-mode-${id}`}>
              <h3 className="mb-1 flex items-center gap-2 text-lg font-semibold text-[var(--ds-fg)]">
                {Icon && <Icon className="h-5 w-5 shrink-0 text-[var(--ds-primary)]" aria-hidden />}
                <Link href={docsPath.mode(id)} className="hover:underline">
                  {entry ? tModes(`${id}.title`) : id}
                </Link>
              </h3>
              {entry && <p className="mb-3 text-sm text-[var(--ds-fg-muted)]">{tModes(`${id}.description`)}</p>}
              <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {modeTopics(id, locale).map((topic) => (
                  <li key={topic.slug}>
                    <Link href={docsPath.modeTopic(id, topic.slug)} className={linkClass}>
                      {topic.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </Prose>
    </>
  )
}

function ModePage({ mode, locale }: { mode: string; locale: DocLocale }) {
  const t = useTranslations('Docs')
  const tModes = useTranslations('Modes')
  const entry = MODE_CATALOG.find((m) => m.id === mode)
  const topics = modeTopics(mode, locale)
  if (!entry || topics.length === 0) return <NotFound />
  const Icon = entry.icon
  return (
    <Prose className="max-sm:prose-base">
      <h1 className="flex items-center gap-3 text-2xl sm:text-3xl [font-family:var(--ds-font-serif)] text-[var(--ds-fg)]">
        <Icon className="h-7 w-7 shrink-0 text-[var(--ds-primary)]" aria-hidden />
        {tModes(`${mode}.title`)}
      </h1>
      <p className="text-[var(--ds-fg-muted)]">{tModes(`${mode}.description`)}</p>
      <dl className="not-prose space-y-3 text-sm">
        <div>
          <dt className="font-medium text-[var(--ds-fg)]">{t('enable')}</dt>
          <dd className="text-[var(--ds-fg-muted)]">{tModes(`${mode}.enable`)}</dd>
          {entry.config && (
            <dd className="mt-1">
              <code className="block whitespace-pre-wrap break-all rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-2 py-1 text-xs text-[var(--ds-fg)]">
                {entry.config}
              </code>
            </dd>
          )}
        </div>
        <div>
          <dt className="font-medium text-[var(--ds-fg)]">{t('howToOpen')}</dt>
          <dd className="text-[var(--ds-fg-muted)]">{tModes(`${mode}.howToOpen`)}</dd>
        </div>
      </dl>
      <h2 className="mt-12 border-b border-[var(--ds-border)] pb-2 text-xl text-[var(--ds-fg)] sm:text-[1.375rem]">{t('topics')}</h2>
      <ul className="not-prose space-y-2">
        {topics.map((topic) => (
          <li key={topic.slug}>
            <Link href={docsPath.modeTopic(mode, topic.slug)} className={linkClass}>
              {topic.title}
            </Link>
          </li>
        ))}
      </ul>
      {entry.href && (
        <p className="not-prose mt-8">
          <Link href={entry.href} className="font-medium text-[var(--ds-primary)] hover:underline">
            {tModes(`${mode}.open`)} →
          </Link>
        </p>
      )}
    </Prose>
  )
}

function NotFound() {
  const t = useTranslations('Docs')
  return (
    <div data-testid="docs-not-found">
      <h1 className="mb-3 text-2xl font-bold text-[var(--ds-fg)]">404</h1>
      <p className="mb-4 text-[var(--ds-fg-muted)]">{t('notFound')}</p>
      <Link href={docsPath.home} className={linkClass}>
        {t('backToDocs')}
      </Link>
    </div>
  )
}

export default function DocsPage() {
  const { '*': splat = '' } = useParams()
  const { pathname } = useLocation()
  const locale: DocLocale = useLocale() === 'ja' ? 'ja' : 'en'
  const route = routeOf(splat)
  const path = `/docs${splat ? `/${splat.replace(/\/+$/, '')}` : ''}`

  let topic: DocTopic | undefined
  if (route.kind === 'topic') topic = commonTopics(locale).find((x) => x.slug === route.slug)
  if (route.kind === 'modeTopic') topic = modeTopics(route.mode, locale).find((x) => x.slug === route.slug)

  const tDocs = useTranslations('Docs')
  const heading = topic?.title ?? (route.kind === 'home' ? tDocs('title') : undefined)
  useEffect(() => {
    document.title = heading ? `${heading} - Utsushi` : 'Utsushi'
  }, [heading])

  // A new page starts at the top (the router does not scroll by itself); a #hash is handled by PageToc.
  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0)
  }, [pathname])

  let body: React.ReactNode
  if (route.kind === 'home') body = <Overview locale={locale} />
  else if (route.kind === 'mode') body = <ModePage mode={route.mode} locale={locale} />
  else if (topic) body = <Topic topic={topic} />
  else body = <NotFound />

  return (
    <div className="flex min-h-screen flex-col bg-[var(--ds-bg)]">
      <SimpleHeader />
      <main className="flex-1">
        <PageContainer
          width="text"
          sidebar={<DocsSidebar locale={locale} path={path} />}
          mobileNav={<DocsSelect locale={locale} path={path} />}
        >
          {body}
        </PageContainer>
      </main>
      <Footer />
    </div>
  )
}

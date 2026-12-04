// The documentation menu: shared topics first, then one group per mode.
// On lg+ it is the left column (DocsSidebar); below lg it is a select box above the text (DocsSelect).

import { useTranslations } from 'use-intl'
import { Link, useRouter } from '@/src/i18n/navigation'
import { MODE_CATALOG } from '@/lib/editor-modes-catalog'
import { commonTopics, docsPath, documentedModes, modeTopics, type DocLocale } from '@/lib/docs'

const itemClass = (active: boolean) =>
  `-ml-px block border-l-2 py-1 pl-3 leading-snug transition-colors ${
    active
      ? 'border-[var(--ds-primary)] font-medium text-[var(--ds-fg)]'
      : 'border-transparent text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'
  }`

const groupTitle = 'mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]'

export function DocsSidebar({ locale, path }: { locale: DocLocale; path: string }) {
  const t = useTranslations('Docs')
  const tModes = useTranslations('Modes')
  return (
    <nav aria-label={t('menu')} className="sticky top-8 max-h-[calc(100vh-4rem)] overflow-y-auto pb-4 text-sm">
      <p className={groupTitle}>{t('common')}</p>
      <ul className="mb-6 space-y-1 border-l border-[var(--ds-border)]">
        <li>
          <Link href={docsPath.home} aria-current={path === docsPath.home ? 'page' : undefined} className={itemClass(path === docsPath.home)}>
            {t('overview')}
          </Link>
        </li>
        {commonTopics(locale).map((topic) => {
          const href = docsPath.topic(topic.slug)
          return (
            <li key={topic.slug}>
              <Link href={href} aria-current={path === href ? 'page' : undefined} className={itemClass(path === href)}>
                {topic.title}
              </Link>
            </li>
          )
        })}
      </ul>
      <p className={groupTitle}>{t('modes')}</p>
      <div className="space-y-5">
        {documentedModes().map((id) => {
          const modeHref = docsPath.mode(id)
          return (
            <div key={id}>
              <Link
                href={modeHref}
                aria-current={path === modeHref ? 'page' : undefined}
                className="mb-1 block font-medium text-[var(--ds-fg)] hover:text-[var(--ds-primary)]"
              >
                {MODE_CATALOG.some((m) => m.id === id) ? tModes(`${id}.title`) : id}
              </Link>
              <ul className="space-y-1 border-l border-[var(--ds-border)]">
                {modeTopics(id, locale).map((topic) => {
                  const href = docsPath.modeTopic(id, topic.slug)
                  return (
                    <li key={topic.slug}>
                      <Link href={href} aria-current={path === href ? 'page' : undefined} className={itemClass(path === href)}>
                        {topic.title}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>
    </nav>
  )
}

export function DocsSelect({ locale, path }: { locale: DocLocale; path: string }) {
  const t = useTranslations('Docs')
  const tModes = useTranslations('Modes')
  const router = useRouter()
  return (
    <label className="block text-sm">
      <span className="sr-only">{t('goTo')}</span>
      <select
        value={path}
        onChange={(e) => router.push(e.target.value)}
        className="w-full rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-3 py-2 text-[var(--ds-fg)]"
        data-testid="docs-select"
      >
        <optgroup label={t('common')}>
          <option value={docsPath.home}>{t('overview')}</option>
          {commonTopics(locale).map((topic) => (
            <option key={topic.slug} value={docsPath.topic(topic.slug)}>
              {topic.title}
            </option>
          ))}
        </optgroup>
        {documentedModes().map((id) => (
          <optgroup key={id} label={MODE_CATALOG.some((m) => m.id === id) ? tModes(`${id}.title`) : id}>
            <option value={docsPath.mode(id)}>{MODE_CATALOG.some((m) => m.id === id) ? tModes(`${id}.title`) : id}</option>
            {modeTopics(id, locale).map((topic) => (
              <option key={topic.slug} value={docsPath.modeTopic(id, topic.slug)}>
                {topic.title}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

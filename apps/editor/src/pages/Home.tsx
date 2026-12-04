import { Link } from '@/src/i18n/navigation'
import { GitHubLogoIcon } from '@radix-ui/react-icons'
import { useTranslations, useLocale } from 'use-intl'
import { VideoEmbed, buttonClass } from '@nakamura196/react-ui'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { Footer } from '@/components/layout/Footer'
import { MODE_CATALOG, type ModeCatalogEntry } from '@/lib/editor-modes-catalog'
import { MODE_CONFIG_PATH } from '@/lib/editor-mode'

const DEMO_VIDEO_ID = 'd6r2OIClx5Q'

export default function HomePage() {
  const t = useTranslations('HomePage')
  const locale = useLocale()

  return (
    <div className="min-h-screen flex flex-col bg-[var(--ds-bg)] text-[var(--ds-fg)]">
      <SimpleHeader />

      {/* Main content */}
      <div className="flex-1">
        {/* Hero Section */}
        <div className="relative overflow-hidden">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 grid gap-10 lg:grid-cols-2 lg:items-center">
            <div className="text-center lg:text-left">
              <h1 className="text-4xl sm:text-5xl font-bold text-[var(--ds-fg)] mb-6">
                {t('title') || 'Utsushi'}
              </h1>
              <p className="text-lg text-[var(--ds-fg-muted)] mb-8 max-w-3xl mx-auto lg:mx-0">
                {t('subtitle')}
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center lg:justify-start mb-8">
                <Link href="/github" className={buttonClass('primary', 'lg', 'gap-2')}>
                  <GitHubLogoIcon className="w-5 h-5" />
                  {t('browseGitHub') || 'Browse GitHub Files'}
                </Link>
                <Link href="/editor" className={buttonClass('secondary', 'lg')}>
                  {t('openEditor') || 'Open Editor'}
                </Link>
              </div>

              {/* Sample Files Links */}
              <div className="flex flex-col items-center lg:items-start">
                <p className="text-sm text-[var(--ds-fg-muted)] mb-3">{t('samples.tryFirst')}</p>
                <div className="flex flex-wrap gap-3 justify-center lg:justify-start">
                  <Link
                    href="/editor?sample=japanese"
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md text-[var(--ds-primary)] border border-[var(--ds-border)] bg-[var(--ds-surface)] hover:bg-[var(--ds-surface-2)] transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                    </svg>
                    {t('samples.japanese.title')}
                  </Link>
                  <Link
                    href="/editor?sample=english"
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md text-[var(--ds-primary)] border border-[var(--ds-border)] bg-[var(--ds-surface)] hover:bg-[var(--ds-surface-2)] transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                    {t('samples.english.title')}
                  </Link>
                </div>
              </div>
            </div>
            {/* Demo video next to the title, so it is seen without scrolling */}
            <div>
              <VideoEmbed
                videoId={DEMO_VIDEO_ID}
                title={t('demo.title')}
                captions
                ccLangPref={locale}
                hl={locale}
              />
              <p className="mt-3 text-sm text-center text-[var(--ds-fg-muted)]">{t('demo.subtitle')}</p>
            </div>
          </div>
        </div>

        {/* Modes Section: rendered from lib/editor-modes-catalog.ts */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16" aria-labelledby="modes-title">
          <h2 id="modes-title" className="text-3xl font-bold text-center text-[var(--ds-fg)] mb-3">
            {t('modes.title')}
          </h2>
          <p className="text-center text-[var(--ds-fg-muted)] max-w-3xl mx-auto mb-10">
            {t('modes.intro', { file: MODE_CONFIG_PATH })}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {MODE_CATALOG.map((mode) => (
              <ModeCard key={mode.id} mode={mode} />
            ))}
          </div>
        </section>

        {/* Shared features */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <h2 className="text-3xl font-bold text-center text-[var(--ds-fg)] mb-12">
            {t('features.title')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <FeatureCard
              icon={<GitHubLogoIcon className="w-8 h-8" />}
              title={t('features.files.title')}
              description={t('features.files.description')}
            />
            <FeatureCard
              icon={
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              }
              title={t('features.iiif.title')}
              description={t('features.iiif.description')}
            />
            <FeatureCard
              icon={
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
                </svg>
              }
              title={t('features.languages.title')}
              description={t('features.languages.description')}
            />
          </div>
        </div>

        {/* How it Works Section */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <h2 className="text-3xl font-bold text-center text-[var(--ds-fg)] mb-12">
            {t('howItWorks.title')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <StepCard number="1" title={t('howItWorks.step1.title')} description={t('howItWorks.step1.description')} />
            <StepCard number="2" title={t('howItWorks.step2.title')} description={t('howItWorks.step2.description')} />
            <StepCard number="3" title={t('howItWorks.step3.title')} description={t('howItWorks.step3.description')} />
            <StepCard number="4" title={t('howItWorks.step4.title')} description={t('howItWorks.step4.description')} />
          </div>
        </div>

        {/* CTA Section */}
        <div className="bg-[var(--ds-primary)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
            <h2 className="text-3xl font-bold text-[var(--ds-primary-fg)] mb-4">{t('cta.title')}</h2>
            <p className="text-xl text-[var(--ds-primary-fg)]/90 mb-8">{t('cta.subtitle')}</p>
            <Link
              href="/github"
              className="inline-flex items-center px-8 py-4 text-lg font-medium rounded-lg text-[var(--ds-primary)] bg-[var(--ds-bg)] hover:bg-[var(--ds-surface)] transition-colors"
            >
              {t('cta.button')}
            </Link>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  )
}

function ModeCard({ mode }: { mode: ModeCatalogEntry }) {
  const t = useTranslations('Modes')
  const tHome = useTranslations('HomePage')
  const Icon = mode.icon
  return (
    <article
      data-mode={mode.id}
      className="flex flex-col bg-[var(--ds-bg)] rounded-lg border border-[var(--ds-border)] shadow-sm p-6"
    >
      {mode.image && (
        <img
          src={mode.image}
          alt={t(`${mode.id}.imageAlt`)}
          width={1200}
          height={750}
          loading="lazy"
          decoding="async"
          // A file not there yet: show the card without a broken picture.
          onError={(e) => {
            e.currentTarget.hidden = true
          }}
          className="block w-full aspect-[16/10] object-cover object-top rounded-md border border-[var(--ds-border)] bg-[var(--ds-surface)] mb-4"
        />
      )}
      <div className="flex items-center gap-3 mb-3">
        <Icon className="w-7 h-7 shrink-0 text-[var(--ds-primary)]" aria-hidden />
        <h3 className="text-xl font-semibold text-[var(--ds-fg)]">{t(`${mode.id}.title`)}</h3>
      </div>
      <p className="text-[var(--ds-fg)] mb-4">{t(`${mode.id}.description`)}</p>
      <dl className="text-sm space-y-3 mb-5">
        <div>
          <dt className="font-medium text-[var(--ds-fg)]">{tHome('modes.enable')}</dt>
          <dd className="text-[var(--ds-fg-muted)]">{t(`${mode.id}.enable`)}</dd>
          {mode.config && (
            <dd className="mt-1">
              <code className="block whitespace-pre-wrap break-all rounded bg-[var(--ds-surface)] border border-[var(--ds-border)] px-2 py-1 text-xs text-[var(--ds-fg)]">
                {mode.config}
              </code>
            </dd>
          )}
        </div>
        <div>
          <dt className="font-medium text-[var(--ds-fg)]">{tHome('modes.howToOpen')}</dt>
          <dd className="text-[var(--ds-fg-muted)]">{t(`${mode.id}.howToOpen`)}</dd>
        </div>
      </dl>
      <div className="mt-auto flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {mode.href && (
          <Link href={mode.href} className="font-medium text-[var(--ds-primary)] hover:underline">
            {t(`${mode.id}.open`)} →
          </Link>
        )}
        <Link href={`/docs/modes/${mode.id}`} className="text-[var(--ds-fg-muted)] hover:underline">
          {tHome('modes.moreHelp')}
        </Link>
      </div>
    </article>
  )
}

function FeatureCard({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="bg-[var(--ds-bg)] rounded-lg border border-[var(--ds-border)] shadow-sm p-6 hover:shadow-md transition-shadow">
      <div className="text-[var(--ds-primary)] mb-4">{icon}</div>
      <h3 className="text-xl font-semibold text-[var(--ds-fg)] mb-2">{title}</h3>
      <p className="text-[var(--ds-fg-muted)]">{description}</p>
    </div>
  )
}

function StepCard({ number, title, description }: { number: string; title: string; description: string }) {
  return (
    <div className="text-center">
      <div className="w-12 h-12 bg-[var(--ds-primary)] text-[var(--ds-primary-fg)] rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-4">
        {number}
      </div>
      <h3 className="text-lg font-semibold text-[var(--ds-fg)] mb-2">{title}</h3>
      <p className="text-[var(--ds-fg-muted)] text-sm">{description}</p>
    </div>
  )
}

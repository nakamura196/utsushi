// The outer frame of a page body. Width and padding are decided here only, not on each page.
// Ported from Kasane / Awase (src/components/layout/PageContainer.tsx), with one addition: the optional
// `sidebar` and `mobileNav` props of the documentation pages (marked below).
// - wide: the top page and list pages (cards side by side). Same frame as the header and footer
//   (`container mx-auto px-4`), so the left and right edges line up.
// - text: pages meant to be read (help, news). The frame is the same, so the left edge still lines up,
//   but the text is left-aligned and wraps at 768px: lines that are too long are hard to read.
//   On wide screens the space to the right holds a list of the page's sections (PageToc).
// Pages that use the whole screen (editor, books) do not use this.
import { useId } from 'react'
import PageToc from './PageToc'

export const PAGE_FRAME = 'container mx-auto px-4'

const WIDTHS = {
  wide: '',
  text: 'max-w-3xl',
} as const

export default function PageContainer({
  width = 'wide',
  className = '',
  sidebar,
  mobileNav,
  children,
}: {
  width?: keyof typeof WIDTHS
  className?: string
  /** Added for the documentation: a menu in a left column on lg+ (text width only). */
  sidebar?: React.ReactNode
  /** Added for the documentation: shown above the text below lg, where the sidebar is hidden. */
  mobileNav?: React.ReactNode
  children: React.ReactNode
}) {
  const contentId = `page-content-${useId().replace(/:/g, '')}`
  return (
    <div className="min-h-[60vh] py-8 sm:py-12 bg-[var(--ds-bg)]">
      <div className={PAGE_FRAME}>
        {width === 'text' ? (
          <div className={`lg:flex lg:items-start ${sidebar ? 'lg:gap-8 xl:gap-12' : 'lg:gap-12'}`}>
            {sidebar && (
              <aside className="hidden lg:block lg:w-48 xl:w-56 lg:shrink-0 lg:self-stretch">{sidebar}</aside>
            )}
            <div id={contentId} className={`min-w-0 flex-1 ${WIDTHS.text} ${className}`.trim()}>
              {mobileNav && <div className="lg:hidden mb-6">{mobileNav}</div>}
              {children}
            </div>
            <aside className="hidden lg:block lg:w-56 lg:shrink-0 lg:self-stretch">
              <PageToc targetId={contentId} />
            </aside>
          </div>
        ) : (
          <div className={`${WIDTHS[width]} ${className}`.trim()}>{children}</div>
        )}
      </div>
    </div>
  )
}

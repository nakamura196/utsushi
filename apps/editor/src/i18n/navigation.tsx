// Locale-aware navigation, replacing next-intl's `createNavigation`.
// Paths are written without the locale (`/editor`); these helpers add
// `/{locale}` in front, so `<Link href="/help">` on /ja/... goes to /ja/help.

import { forwardRef, useMemo, type AnchorHTMLAttributes } from 'react'
import { Link as RouterLink, useLocation } from 'react-router'
import { useLocale } from 'use-intl'
import { useRouter as useAppRouter, type AppRouter } from '../navigation'
import { isLocale, type Locale } from './routing'

export function localizePath(href: string, locale: string): string {
  if (!href.startsWith('/')) return href // query-only or external
  return href === '/' ? `/${locale}` : `/${locale}${href}`
}

/** Strip a leading `/{locale}` from a path. */
export function stripLocale(pathname: string): string {
  const [, first, ...rest] = pathname.split('/')
  if (isLocale(first)) return '/' + rest.join('/')
  return pathname
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string
  locale?: Locale
}

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { href, locale, ...rest },
  ref,
) {
  const current = useLocale()
  return <RouterLink ref={ref} to={localizePath(href, locale ?? current)} {...rest} />
})

export function useRouter(): AppRouter {
  const router = useAppRouter()
  const locale = useLocale()
  return useMemo(
    () => ({
      push: (href, options) => router.push(localizePath(href, locale), options),
      replace: (href, options) => router.replace(localizePath(href, locale), options),
      back: router.back,
    }),
    [router, locale],
  )
}

/** Current path without the locale prefix. */
export function usePathname(): string {
  return stripLocale(useLocation().pathname)
}

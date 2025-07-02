import createMiddleware from 'next-intl/middleware'
import { routing } from './src/i18n/routing'

export default createMiddleware({
  locales: routing.locales,
  defaultLocale: routing.defaultLocale
})

export const config = {
  // Match only internationalized pathnames
  matcher: ['/', '/(ja|en)/:path*']
}
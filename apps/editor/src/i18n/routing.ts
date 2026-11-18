export const routing = {
  // A list of all locales that are supported
  locales: ['en', 'ja'] as const,

  // Used when no locale matches
  defaultLocale: 'en' as const
}

export type Locale = (typeof routing.locales)[number]

export function isLocale(value: string | undefined): value is Locale {
  return !!value && (routing.locales as readonly string[]).includes(value)
}

/** Pick `ja` or `en` from the browser's language list (replaces the next-intl middleware). */
export function detectLocale(languages: readonly string[] = navigator.languages ?? [navigator.language]): Locale {
  for (const lang of languages) {
    const base = lang.toLowerCase().split('-')[0]
    if (isLocale(base)) return base
  }
  return routing.defaultLocale
}

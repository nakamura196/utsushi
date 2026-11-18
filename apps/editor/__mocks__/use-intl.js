// Stub for use-intl: keys come back untranslated, locale is always ja.
export const useTranslations = () => {
  return (key, values) => {
    if (values) {
      // Simple interpolation for values like {count}
      let result = key
      Object.entries(values).forEach(([k, v]) => {
        result = result.replace(`{{${k}}}`, v)
      })
      return result
    }
    return key
  }
}

export const useLocale = () => 'ja'

export const NextIntlClientProvider = ({ children }) => children
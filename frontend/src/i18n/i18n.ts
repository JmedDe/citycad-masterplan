export type AppLocale = 'es' | 'en'

export const LOCALE_STORAGE_KEY = 'citycad_locale'

export function detectInitialLocale(): AppLocale {
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY)
    if (saved === 'es' || saved === 'en') {
      document.documentElement.lang = saved
      return saved
    }
  } catch {
    // ignore storage errors
  }
  const navLang = (typeof navigator !== 'undefined' ? navigator.language : '') || ''
  const detected: AppLocale = navLang.toLowerCase().startsWith('es') ? 'es' : 'en'
  try {
    document.documentElement.lang = detected
  } catch {
    // ignore DOM errors
  }
  return detected
}

export function tx(locale: AppLocale, es: string, en: string): string {
  return locale === 'en' ? en : es
}

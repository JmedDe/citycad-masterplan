import { useCallback } from 'react'
import { useEditorStore } from '../store/useEditorStore'
import { tx, type AppLocale } from './i18n'

export function useLocale(): AppLocale {
  return useEditorStore((s) => s.locale)
}

export function useT() {
  const locale = useEditorStore((s) => s.locale)
  return useCallback((es: string, en: string) => tx(locale, es, en), [locale])
}

export { tx, type AppLocale } from './i18n'

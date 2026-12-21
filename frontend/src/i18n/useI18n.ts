import { useContext } from 'react'
import { I18nContext } from './context'
import type { I18nContextValue } from './context'
import { translations } from './translations'
import type { Language, TranslationKey } from './translations'

export { I18nContext }
export type { I18nContextValue }

export function interpolate(
  template: string,
  vars?: Record<string, string | number>,
): string {
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    vars[key] !== undefined ? String(vars[key]) : `{${key}}`,
  )
}

export function translate(
  language: Language,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  return interpolate(translations[language][key], vars)
}

const fallbackValue: I18nContextValue = {
  language: 'es',
  locale: 'es-ES',
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (key, vars) => translate('es', key, vars),
  getStatusLabel: (status) => translate('es', `status.${status}`),
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext) ?? fallbackValue
}

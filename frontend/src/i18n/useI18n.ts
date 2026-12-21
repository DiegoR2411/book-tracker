import { createContext, useContext } from 'react'
import type { ReadingStatus } from '../types/api'
import { translations } from './translations'
import type { Language, TranslationKey } from './translations'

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

export interface I18nContextValue {
  language: Language
  locale: string
  setLanguage: (language: Language) => void
  toggleLanguage: () => void
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string
  getStatusLabel: (status: ReadingStatus) => string
}

const defaultValue: I18nContextValue = {
  language: 'es',
  locale: 'es-ES',
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (key, vars) => translate('es', key, vars),
  getStatusLabel: (status) => translate('es', `status.${status}`),
}

export const I18nContext = createContext<I18nContextValue>(defaultValue)

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}

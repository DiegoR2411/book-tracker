import { createContext } from 'react'
import type { ReadingStatus } from '../types/api'
import type { Language, TranslationKey } from './translations'

export interface I18nContextValue {
  language: Language
  locale: string
  setLanguage: (language: Language) => void
  toggleLanguage: () => void
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string
  getStatusLabel: (status: ReadingStatus) => string
}

export const I18nContext = createContext<I18nContextValue | null>(null)

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Language } from './translations'
import { I18nContext, translate } from './useI18n'
import type { I18nContextValue } from './useI18n'

const STORAGE_KEY = 'book-tracker-lang'

interface I18nProviderProps {
  children: ReactNode
  initialLanguage?: Language
}

export function I18nProvider({ children, initialLanguage }: I18nProviderProps) {
  const [language, setLanguageState] = useState<Language>(() => {
    if (initialLanguage) return initialLanguage
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored === 'en' ? 'en' : 'es'
  })

  useEffect(() => {
    document.documentElement.lang = language
    localStorage.setItem(STORAGE_KEY, language)
  }, [language])

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next)
  }, [])

  const toggleLanguage = useCallback(() => {
    setLanguageState((current) => (current === 'es' ? 'en' : 'es'))
  }, [])

  const value = useMemo<I18nContextValue>(() => {
    const locale = language === 'en' ? 'en-US' : 'es-ES'
    return {
      language,
      locale,
      setLanguage,
      toggleLanguage,
      t: (key, vars) => translate(language, key, vars),
      getStatusLabel: (status) => translate(language, `status.${status}`),
    }
  }, [language, setLanguage, toggleLanguage])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

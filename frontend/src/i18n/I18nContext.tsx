import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { I18nContext } from './context'
import type { I18nContextValue } from './context'
import type { Language } from './translations'
import { translate } from './useI18n'

const STORAGE_KEY = 'book-tracker-lang'

function readStoredLanguage(): Language {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'es'
  } catch {
    return 'es'
  }
}

interface I18nProviderProps {
  children: ReactNode
  initialLanguage?: Language
}

export function I18nProvider({ children, initialLanguage }: I18nProviderProps) {
  const [language, setLanguageState] = useState<Language>(
    () => initialLanguage ?? readStoredLanguage(),
  )

  useEffect(() => {
    document.documentElement.lang = language
    try {
      localStorage.setItem(STORAGE_KEY, language)
    } catch {
      // Ignore storage quota/privacy restrictions.
    }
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

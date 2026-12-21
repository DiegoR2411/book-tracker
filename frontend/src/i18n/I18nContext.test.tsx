import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Header } from '../components/Header'
import { I18nProvider } from './I18nContext'
import { en, es } from './translations'
import { translate } from './useI18n'

describe('i18n', () => {
  afterEach(() => {
    localStorage.clear()
    document.documentElement.lang = ''
  })

  it('keeps Spanish and English dictionaries in complete key parity with non-empty values', () => {
    const esKeys = Object.keys(es).sort()
    const enKeys = Object.keys(en).sort()

    expect(enKeys).toEqual(esKeys)
    for (const key of esKeys) {
      expect(es[key as keyof typeof es].trim().length).toBeGreaterThan(0)
      expect(en[key as keyof typeof en].trim().length).toBeGreaterThan(0)
    }
  })

  it('interpolates template variables cleanly in both languages', () => {
    expect(translate('es', 'library.filteredCount', { shown: 2, total: 5 })).toBe(
      '2 de 5 libros',
    )
    expect(translate('en', 'library.filteredCount', { shown: 2, total: 5 })).toBe(
      '2 of 5 books',
    )
  })

  it('toggles between Spanish and English in Header and persists preference', async () => {
    const user = userEvent.setup()

    render(
      <I18nProvider initialLanguage="es">
        <Header
          apiStatus="online"
          theme="light"
          user={null}
          onToggleTheme={vi.fn()}
          onOpenProfile={vi.fn()}
          onSignOut={vi.fn()}
        />
      </I18nProvider>,
    )

    expect(screen.getByText('Modo oscuro')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('es')

    await user.click(screen.getByRole('button', { name: /Cambiar idioma a inglés/i }))

    expect(screen.getByText('Dark mode')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem('book-tracker-lang')).toBe('en')

    await user.click(screen.getByRole('button', { name: /Switch language to Spanish/i }))

    expect(screen.getByText('Modo oscuro')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('es')
    expect(localStorage.getItem('book-tracker-lang')).toBe('es')
  })
})

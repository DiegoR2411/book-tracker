import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/useI18n'
import type { ApiStatus, Theme, UserProfile } from '../types/api'

interface HeaderProps {
  apiStatus: ApiStatus
  theme: Theme
  user: UserProfile | null
  onToggleTheme: () => void
  onOpenProfile: () => void
  onSignOut: () => void
}

export function Header({
  apiStatus,
  theme,
  user,
  onToggleTheme,
  onOpenProfile,
  onSignOut,
}: HeaderProps) {
  const { language, toggleLanguage, t } = useI18n()
  const [confirmingSignOut, setConfirmingSignOut] = useState(false)
  const label = user?.display_name || user?.username || ''
  const initial = label ? label.charAt(0).toUpperCase() : ''

  useEffect(() => {
    if (!confirmingSignOut) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setConfirmingSignOut(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [confirmingSignOut])

  return (
    <>
      <header className="topbar d-flex flex-column flex-sm-row">
        <a className="brand" href="/" aria-label={t('header.homeAria')}>
          <span className="brand-mark">B</span>
          <span>BookTracker</span>
        </a>
        <div className="topbar-right">
          <span className={`api-status api-${apiStatus}`} role="status">
            <i />
            {apiStatus === 'checking'
              ? t('header.apiChecking')
              : apiStatus === 'online'
                ? t('header.apiOnline')
                : t('header.apiOffline')}
          </span>
          <button
            type="button"
            className="text-button lang-button"
            onClick={toggleLanguage}
            aria-label={t('header.switchLangAria')}
          >
            {language === 'es' ? 'EN' : 'ES'}
          </button>
          <button
            type="button"
            className="theme-button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'light' ? t('header.enableDarkAria') : t('header.enableLightAria')
            }
            aria-pressed={theme === 'dark'}
          >
            <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
            <span>{theme === 'light' ? t('header.darkMode') : t('header.lightMode')}</span>
          </button>
          {user && (
            <>
              <button
                type="button"
                className="profile-trigger"
                onClick={onOpenProfile}
                aria-label={t('header.openProfileAria')}
              >
                <span className="profile-avatar-mini" aria-hidden="true">
                  {initial}
                </span>
                <span className="welcome-user">{label}</span>
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => setConfirmingSignOut(true)}
              >
                {t('header.signOut')}
              </button>
            </>
          )}
        </div>
      </header>

      {confirmingSignOut && user && (
        <div
          className="modal-backdrop-layer"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setConfirmingSignOut(false)
          }}
        >
          <div
            className="detail-modal confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-confirm-title"
          >
            <div className="detail-modal-header">
              <span className="section-kicker">{t('signOut.kicker')}</span>
              <button
                type="button"
                className="modal-close-button"
                onClick={() => setConfirmingSignOut(false)}
                aria-label={t('common.close')}
              >
                ×
              </button>
            </div>
            <div className="detail-modal-body">
              <h2 id="signout-confirm-title" className="confirm-modal-title">
                {t('signOut.title')}
              </h2>
              <p className="confirm-modal-text">
                {t('signOut.bodyBefore')} <strong>@{user.username}</strong>.{' '}
                {t('signOut.bodyAfter')}
              </p>
              <div className="panel-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setConfirmingSignOut(false)}
                >
                  {t('signOut.cancel')}
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => {
                    setConfirmingSignOut(false)
                    onSignOut()
                  }}
                >
                  {t('signOut.confirm')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

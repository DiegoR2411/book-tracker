import { useEffect, useState } from 'react'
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
        <a className="brand" href="/" aria-label="Book Tracker, inicio">
          <span className="brand-mark">B</span>
          <span>BookTracker</span>
        </a>
        <div className="topbar-right">
          <span className={`api-status api-${apiStatus}`} role="status">
            <i />
            {apiStatus === 'checking'
              ? 'Conectando API'
              : apiStatus === 'online'
                ? 'API conectada'
                : 'API desconectada'}
          </span>
          <button
            className="theme-button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'}
            aria-pressed={theme === 'dark'}
          >
            <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
            <span>{theme === 'light' ? 'Modo oscuro' : 'Modo claro'}</span>
          </button>
          {user && (
            <>
              <button
                type="button"
                className="profile-trigger"
                onClick={onOpenProfile}
                aria-label="Abrir mi perfil"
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
                Salir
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
              <span className="section-kicker">CERRAR SESIÓN</span>
              <button
                type="button"
                className="modal-close-button"
                onClick={() => setConfirmingSignOut(false)}
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>
            <div className="detail-modal-body">
              <h2 id="signout-confirm-title" className="confirm-modal-title">
                ¿Seguro que quieres salir?
              </h2>
              <p className="confirm-modal-text">
                Se cerrará tu sesión actual como <strong>@{user.username}</strong>.
                Tendrás que volver a iniciar sesión para acceder a tu biblioteca.
              </p>
              <div className="panel-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setConfirmingSignOut(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => {
                    setConfirmingSignOut(false)
                    onSignOut()
                  }}
                >
                  Cerrar sesión
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

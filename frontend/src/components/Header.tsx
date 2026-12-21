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
  const label = user?.display_name || user?.username || ''
  const initial = label ? label.charAt(0).toUpperCase() : ''

  return (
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
            <button className="text-button" onClick={onSignOut}>
              Salir
            </button>
          </>
        )}
      </div>
    </header>
  )
}

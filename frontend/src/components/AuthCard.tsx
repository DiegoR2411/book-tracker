import type { FormEvent } from 'react'
import type { AuthMode } from '../types/api'

interface AuthCardProps {
  authMode: AuthMode
  username: string
  email: string
  password: string
  busy: boolean
  onAuthModeChange: (mode: AuthMode) => void
  onUsernameChange: (value: string) => void
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function AuthCard({
  authMode,
  username,
  email,
  password,
  busy,
  onAuthModeChange,
  onUsernameChange,
  onEmailChange,
  onPasswordChange,
  onSubmit,
}: AuthCardProps) {
  return (
    <section className="auth-layout row justify-content-center mx-0">
      <div className="auth-card col-12 col-sm-10 col-md-7 col-lg-5 col-xl-4">
        <div className="auth-tabs" role="tablist">
          <button
            className={authMode === 'login' ? 'active' : ''}
            onClick={() => onAuthModeChange('login')}
            role="tab"
            aria-selected={authMode === 'login'}
          >
            Iniciar sesión
          </button>
          <button
            className={authMode === 'register' ? 'active' : ''}
            onClick={() => onAuthModeChange('register')}
            role="tab"
            aria-selected={authMode === 'register'}
          >
            Crear cuenta
          </button>
        </div>
        <h2>{authMode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</h2>
        <p className="form-subtitle">
          {authMode === 'login' ? 'Accede a tu biblioteca.' : 'Regístrate para empezar.'}
        </p>
        <form onSubmit={onSubmit}>
          {authMode === 'register' && (
            <label>
              Nombre de usuario
              <input
                value={username}
                onChange={(event) => onUsernameChange(event.target.value)}
                minLength={3}
                maxLength={50}
                autoComplete="username"
                required
                placeholder="cómo te llamamos"
              />
            </label>
          )}
          <label>
            Correo electrónico
            <input
              type="email"
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              autoComplete="email"
              required
              placeholder="tu@correo.com"
            />
          </label>
          <label>
            Contraseña
            <input
              type="password"
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              minLength={8}
              maxLength={128}
              autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
              required
              placeholder="Al menos 8 caracteres"
            />
          </label>
          <button className="primary-button auth-submit" disabled={busy}>
            {busy
              ? 'Un momento...'
              : authMode === 'login'
                ? 'Entrar a mi biblioteca'
                : 'Crear mi cuenta'}
            <span aria-hidden="true">→</span>
          </button>
        </form>
      </div>
    </section>
  )
}

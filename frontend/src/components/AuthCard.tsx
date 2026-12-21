import type { FormEvent } from 'react'
import { useI18n } from '../i18n/useI18n'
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
  const { t } = useI18n()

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
            {t('auth.loginTab')}
          </button>
          <button
            className={authMode === 'register' ? 'active' : ''}
            onClick={() => onAuthModeChange('register')}
            role="tab"
            aria-selected={authMode === 'register'}
          >
            {t('auth.registerTab')}
          </button>
        </div>
        <h2>{authMode === 'login' ? t('auth.loginTab') : t('auth.registerTab')}</h2>
        <p className="form-subtitle">
          {authMode === 'login' ? t('auth.loginSubtitle') : t('auth.registerSubtitle')}
        </p>
        <form onSubmit={onSubmit}>
          {authMode === 'register' && (
            <label>
              {t('auth.username')}
              <input
                value={username}
                onChange={(event) => onUsernameChange(event.target.value)}
                minLength={3}
                maxLength={50}
                autoComplete="username"
                required
                placeholder={t('auth.usernamePlaceholder')}
              />
            </label>
          )}
          <label>
            {t('auth.email')}
            <input
              type="email"
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              autoComplete="email"
              required
              placeholder={t('auth.emailPlaceholder')}
            />
          </label>
          <label>
            {t('auth.password')}
            <input
              type="password"
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              minLength={8}
              maxLength={128}
              autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
              required
              placeholder={t('auth.passwordPlaceholder')}
            />
          </label>
          <button className="primary-button auth-submit" disabled={busy}>
            {busy
              ? t('auth.busy')
              : authMode === 'login'
                ? t('auth.loginSubmit')
                : t('auth.registerSubmit')}
            <span aria-hidden="true">→</span>
          </button>
        </form>
      </div>
    </section>
  )
}

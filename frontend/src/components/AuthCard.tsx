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

  const features = [
    {
      icon: '01',
      title: t('landing.featureTrackTitle'),
      body: t('landing.featureTrackBody'),
    },
    {
      icon: '02',
      title: t('landing.featureReviewsTitle'),
      body: t('landing.featureReviewsBody'),
    },
    {
      icon: '03',
      title: t('landing.featureGoalsTitle'),
      body: t('landing.featureGoalsBody'),
    },
    {
      icon: '04',
      title: t('landing.featureDiscoverTitle'),
      body: t('landing.featureDiscoverBody'),
    },
  ]

  return (
    <section className="auth-layout">
      <div className="row g-4 g-lg-5 align-items-center justify-content-between">
        <div className="col-12 col-lg-6 landing-pitch">
          <span className="section-kicker">{t('landing.kicker')}</span>
          <h2>{t('landing.title')}</h2>
          <p className="landing-subtitle">{t('landing.subtitle')}</p>
          <div className="landing-features-grid">
            {features.map((item) => (
              <div className="landing-feature-card" key={item.icon}>
                <span className="landing-feature-num">{item.icon}</span>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="col-12 col-lg-5 d-flex justify-content-center justify-content-lg-end">
          <div className="auth-card w-100">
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
        </div>
      </div>
    </section>
  )
}

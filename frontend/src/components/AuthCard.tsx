import { useState } from 'react'
import type { FormEvent } from 'react'
import { confirmPasswordReset, requestPasswordReset } from '../api/auth'
import { useI18n } from '../i18n/useI18n'
import type { AuthMode } from '../types/api'

interface AuthCardProps {
  authMode: AuthMode
  username: string
  email: string
  password: string
  initialResetToken?: string
  busy: boolean
  onAuthModeChange: (mode: AuthMode) => void
  onUsernameChange: (value: string) => void
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onResetComplete?: (message: string) => void
}

export function AuthCard({
  authMode,
  username,
  email,
  password,
  initialResetToken = '',
  busy,
  onAuthModeChange,
  onUsernameChange,
  onEmailChange,
  onPasswordChange,
  onSubmit,
  onResetComplete,
}: AuthCardProps) {
  const { t } = useI18n()
  const [resetToken, setResetToken] = useState(initialResetToken)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [recoveryError, setRecoveryError] = useState('')
  const [recoveryNotice, setRecoveryNotice] = useState('')
  const [devResetToken, setDevResetToken] = useState<string | null>(null)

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

  function switchMode(nextMode: AuthMode) {
    setRecoveryError('')
    setRecoveryNotice('')
    setDevResetToken(null)
    onAuthModeChange(nextMode)
  }

  async function handleForgotSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setRecoveryBusy(true)
    setRecoveryError('')
    setRecoveryNotice('')
    setDevResetToken(null)
    try {
      const response = await requestPasswordReset(email)
      setRecoveryNotice(t('auth.forgotSent'))
      if (response.dev_reset_token) {
        setDevResetToken(response.dev_reset_token)
      }
    } catch (cause) {
      setRecoveryError(
        cause instanceof Error ? cause.message : t('feedback.loginError'),
      )
    } finally {
      setRecoveryBusy(false)
    }
  }

  async function handleResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setRecoveryError('')
    if (newPassword.length < 8) {
      setRecoveryError(t('profile.passwordTooShort'))
      return
    }
    if (newPassword !== confirmPassword) {
      setRecoveryError(t('profile.passwordMismatch'))
      return
    }
    setRecoveryBusy(true)
    try {
      await confirmPasswordReset({
        token: resetToken.trim(),
        new_password: newPassword,
      })
      setResetToken('')
      setNewPassword('')
      setConfirmPassword('')
      setDevResetToken(null)
      onAuthModeChange('login')
      onResetComplete?.(t('auth.resetSuccess'))
    } catch (cause) {
      setRecoveryError(
        cause instanceof Error ? cause.message : t('profile.passwordError'),
      )
    } finally {
      setRecoveryBusy(false)
    }
  }

  const isRecoveryMode = authMode === 'forgot' || authMode === 'reset'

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
            {!isRecoveryMode && (
              <div className="auth-tabs" role="tablist">
                <button
                  type="button"
                  className={authMode === 'login' ? 'active' : ''}
                  onClick={() => switchMode('login')}
                  role="tab"
                  aria-selected={authMode === 'login'}
                >
                  {t('auth.loginTab')}
                </button>
                <button
                  type="button"
                  className={authMode === 'register' ? 'active' : ''}
                  onClick={() => switchMode('register')}
                  role="tab"
                  aria-selected={authMode === 'register'}
                >
                  {t('auth.registerTab')}
                </button>
              </div>
            )}

            {recoveryError && (
              <div className="feedback feedback-error auth-inline-feedback" role="status">
                <span>{recoveryError}</span>
              </div>
            )}
            {recoveryNotice && (
              <div className="feedback feedback-success auth-inline-feedback" role="status">
                <span>{recoveryNotice}</span>
              </div>
            )}

            {authMode === 'forgot' ? (
              <>
                <h2>{t('auth.forgotTitle')}</h2>
                <p className="form-subtitle">{t('auth.forgotSubtitle')}</p>
                <form onSubmit={handleForgotSubmit}>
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
                  <button
                    className="primary-button auth-submit"
                    disabled={recoveryBusy}
                  >
                    {recoveryBusy ? t('auth.busy') : t('auth.forgotSubmit')}
                    <span aria-hidden="true">→</span>
                  </button>
                </form>

                {devResetToken && (
                  <div className="auth-dev-reset-box">
                    <p>{t('auth.forgotDevHint')}</p>
                    <button
                      type="button"
                      className="card-link-button"
                      onClick={() => {
                        setResetToken(devResetToken)
                        setRecoveryNotice('')
                        setDevResetToken(null)
                        onAuthModeChange('reset')
                      }}
                    >
                      {t('auth.forgotDevAction')}
                    </button>
                  </div>
                )}

                <div className="auth-secondary-links">
                  <button
                    type="button"
                    className="muted-link-button"
                    onClick={() => switchMode('login')}
                  >
                    {t('auth.backToLogin')}
                  </button>
                  <button
                    type="button"
                    className="card-link-button"
                    onClick={() => switchMode('reset')}
                  >
                    {t('auth.haveResetToken')}
                  </button>
                </div>
              </>
            ) : authMode === 'reset' ? (
              <>
                <h2>{t('auth.resetTitle')}</h2>
                <p className="form-subtitle">{t('auth.resetSubtitle')}</p>
                <form onSubmit={handleResetSubmit}>
                  <label>
                    {t('auth.resetTokenLabel')}
                    <input
                      type="text"
                      value={resetToken}
                      onChange={(event) => setResetToken(event.target.value)}
                      minLength={16}
                      required
                      placeholder={t('auth.resetTokenPlaceholder')}
                    />
                  </label>
                  <label>
                    {t('auth.resetNewPassword')}
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      required
                      placeholder={t('auth.passwordPlaceholder')}
                    />
                  </label>
                  <label>
                    {t('auth.resetConfirmPassword')}
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      required
                      placeholder={t('auth.passwordPlaceholder')}
                    />
                  </label>
                  <button
                    className="primary-button auth-submit"
                    disabled={recoveryBusy}
                  >
                    {recoveryBusy ? t('auth.busy') : t('auth.resetSubmit')}
                    <span aria-hidden="true">→</span>
                  </button>
                </form>

                <div className="auth-secondary-links">
                  <button
                    type="button"
                    className="muted-link-button"
                    onClick={() => switchMode('login')}
                  >
                    {t('auth.backToLogin')}
                  </button>
                </div>
              </>
            ) : (
              <>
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
                  {authMode === 'login' && (
                    <div className="auth-forgot-row">
                      <button
                        type="button"
                        className="card-link-button"
                        onClick={() => switchMode('forgot')}
                      >
                        {t('auth.forgotLink')}
                      </button>
                    </div>
                  )}
                  <button className="primary-button auth-submit" disabled={busy}>
                    {busy
                      ? t('auth.busy')
                      : authMode === 'login'
                        ? t('auth.loginSubmit')
                        : t('auth.registerSubmit')}
                    <span aria-hidden="true">→</span>
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

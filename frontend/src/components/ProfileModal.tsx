import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  changeMyPassword,
  getCurrentUser,
  getPublicUserProfile,
  updateMyProfile,
} from '../api/auth'
import { useI18n } from '../i18n/useI18n'
import type { PublicUserProfile, UserProfile } from '../types/api'
import { BookCover } from './BookCover'

export type ProfileTarget =
  | { mode: 'me'; focusGoal?: boolean }
  | { mode: 'public'; username: string }

interface ProfileModalProps {
  target: ProfileTarget
  token: string
  currentUser: UserProfile | null
  onClose: () => void
  onSelectTarget: (target: ProfileTarget) => void
  onProfileUpdated: (profile: UserProfile) => void
}

const CURRENT_YEAR = new Date().getFullYear()

function formatDate(iso: string, locale: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function ProfileModal({
  target,
  token,
  currentUser,
  onClose,
  onSelectTarget,
  onProfileUpdated,
}: ProfileModalProps) {
  const { locale, t } = useI18n()
  const [myProfile, setMyProfile] = useState<UserProfile | null>(
    target.mode === 'me' ? currentUser : null,
  )
  const [publicProfile, setPublicProfile] = useState<PublicUserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editingGoal, setEditingGoal] = useState(
    target.mode === 'me' && Boolean(target.focusGoal),
  )
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const goalQuickInputRef = useRef<HTMLInputElement | null>(null)
  const goalTouchedRef = useRef(false)

  const [usernameInput, setUsernameInput] = useState(currentUser?.username ?? '')
  const [displayNameInput, setDisplayNameInput] = useState(currentUser?.display_name ?? '')
  const [favoriteGenreInput, setFavoriteGenreInput] = useState(
    currentUser?.favorite_genre ?? '',
  )
  const [goalInput, setGoalInput] = useState(
    currentUser?.annual_reading_goal ? String(currentUser.annual_reading_goal) : '',
  )
  const [bioInput, setBioInput] = useState(currentUser?.bio ?? '')
  const [isPublicInput, setIsPublicInput] = useState(currentUser?.is_public ?? true)

  const [changingPassword, setChangingPassword] = useState(false)
  const [currentPasswordInput, setCurrentPasswordInput] = useState('')
  const [newPasswordInput, setNewPasswordInput] = useState('')
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('')

  const [lookupUsername, setLookupUsername] = useState('')
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<number, boolean>>({})

  function syncEditForm(profile: UserProfile, preserveGoal = false) {
    setUsernameInput(profile.username)
    setDisplayNameInput(profile.display_name ?? '')
    setFavoriteGenreInput(profile.favorite_genre ?? '')
    if (!preserveGoal) {
      setGoalInput(profile.annual_reading_goal ? String(profile.annual_reading_goal) : '')
    }
    setBioInput(profile.bio ?? '')
    setIsPublicInput(profile.is_public)
  }

  useEffect(() => {
    let active = true

    if (target.mode === 'me') {
      getCurrentUser(token)
        .then((loaded) => {
          if (!active) return
          setMyProfile(loaded)
          syncEditForm(loaded, goalTouchedRef.current)
          onProfileUpdated(loaded)
        })
        .catch((cause: unknown) => {
          if (!active) return
          setError(cause instanceof Error ? cause.message : t('profile.loadError'))
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    } else {
      getPublicUserProfile(target.username, token)
        .then((loaded) => {
          if (!active) return
          setPublicProfile(loaded)
        })
        .catch((cause: unknown) => {
          if (!active) return
          setError(cause instanceof Error ? cause.message : t('profile.privateError'))
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, token, onProfileUpdated])

  useEffect(() => {
    if (editingGoal && myProfile) {
      goalQuickInputRef.current?.focus()
    }
  }, [editingGoal, myProfile])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedGoal = goalInput.trim()
    let parsedGoal: number | null = null
    if (trimmedGoal) {
      parsedGoal = Number.parseInt(trimmedGoal, 10)
      if (Number.isNaN(parsedGoal) || parsedGoal < 1 || parsedGoal > 1000) {
        setError(t('profile.invalidGoal'))
        return
      }
    }

    setSaving(true)
    setError('')
    setNotice('')
    try {
      const updated = await updateMyProfile(
        {
          username: usernameInput.trim(),
          display_name: displayNameInput.trim() || null,
          favorite_genre: favoriteGenreInput.trim() || null,
          annual_reading_goal: parsedGoal,
          bio: bioInput.trim() || null,
          is_public: isPublicInput,
        },
        token,
      )
      setMyProfile(updated)
      goalTouchedRef.current = false
      syncEditForm(updated)
      onProfileUpdated(updated)
      setEditing(false)
      setEditingGoal(false)
      setNotice(t('profile.updated'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('profile.updateError'))
    } finally {
      setSaving(false)
    }
  }

  async function saveAnnualGoal(parsedGoal: number | null) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const updated = await updateMyProfile({ annual_reading_goal: parsedGoal }, token)
      setMyProfile(updated)
      goalTouchedRef.current = false
      syncEditForm(updated)
      onProfileUpdated(updated)
      setEditingGoal(false)
      setNotice(parsedGoal === null ? t('profile.goalCleared') : t('profile.goalUpdated'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('profile.updateError'))
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedGoal = goalInput.trim()
    if (!trimmedGoal) {
      if (myProfile?.annual_reading_goal !== null && myProfile?.annual_reading_goal !== undefined) {
        await saveAnnualGoal(null)
        return
      }
      setError(t('profile.invalidGoal'))
      return
    }
    const parsedGoal = Number.parseInt(trimmedGoal, 10)
    if (Number.isNaN(parsedGoal) || parsedGoal < 1 || parsedGoal > 1000) {
      setError(t('profile.invalidGoal'))
      return
    }
    await saveAnnualGoal(parsedGoal)
  }

  function openGoalEditor() {
    if (myProfile) {
      setGoalInput(
        myProfile.annual_reading_goal ? String(myProfile.annual_reading_goal) : '',
      )
    }
    goalTouchedRef.current = false
    setEditing(false)
    setEditingGoal(true)
    setError('')
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (newPasswordInput.length < 8) {
      setError(t('profile.passwordTooShort'))
      return
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setError(t('profile.passwordMismatch'))
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await changeMyPassword(
        {
          current_password: currentPasswordInput,
          new_password: newPasswordInput,
        },
        token,
      )
      setCurrentPasswordInput('')
      setNewPasswordInput('')
      setConfirmPasswordInput('')
      setChangingPassword(false)
      setNotice(t('profile.passwordUpdated'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('profile.passwordError'))
    } finally {
      setSaving(false)
    }
  }

  function handleLookupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleaned = lookupUsername.trim().replace(/^@/, '')
    if (!cleaned) return
    onSelectTarget({ mode: 'public', username: cleaned })
  }

  const activeProfile = target.mode === 'me' ? myProfile : publicProfile
  const goal = activeProfile?.annual_reading_goal ?? null
  const finishedThisYear = activeProfile?.stats.finished_this_year ?? 0
  const goalPercent =
    goal && goal > 0 ? Math.min(100, Math.round((finishedThisYear / goal) * 100)) : null

  return (
    <div
      className="modal-backdrop-layer"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
      >
        <div className="detail-modal-header">
          <div className="profile-modal-title-row">
            {target.mode === 'public' && (
              <button
                type="button"
                className="text-button"
                onClick={() => onSelectTarget({ mode: 'me' })}
              >
                {t('profile.backToMine')}
              </button>
            )}
            <span className="section-kicker">
              {target.mode === 'me' ? t('profile.myKicker') : t('profile.publicKicker')}
            </span>
          </div>
          <button
            type="button"
            className="modal-close-button"
            onClick={onClose}
            aria-label={t('profile.closeAria')}
          >
            ×
          </button>
        </div>

        {(error || notice) && (
          <div
            className={`feedback modal-feedback ${error ? 'feedback-error' : 'feedback-success'}`}
            role="status"
          >
            <span>{error || notice}</span>
            <button
              type="button"
              onClick={() => {
                setError('')
                setNotice('')
              }}
              aria-label={t('common.closeMessage')}
            >
              ×
            </button>
          </div>
        )}

        {loading && !activeProfile ? (
          <div className="modal-loading">{t('profile.loading')}</div>
        ) : !activeProfile ? (
          <div className="detail-modal-body">
            <div className="modal-loading">{t('profile.unavailable')}</div>
          </div>
        ) : (
          <div className="detail-modal-body">
            <section className="profile-header-card">
              <div className="profile-avatar-large" aria-hidden="true">
                {(activeProfile.display_name || activeProfile.username)
                  .charAt(0)
                  .toUpperCase()}
              </div>
              <div className="profile-identity">
                <div className="profile-identity-top">
                  <div>
                    <h2 id="profile-modal-title">
                      {activeProfile.display_name || activeProfile.username}
                    </h2>
                    <span className="profile-handle">@{activeProfile.username}</span>
                  </div>
                  {target.mode === 'me' && (
                    <div className="review-owner-actions">
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          onSelectTarget({
                            mode: 'public',
                            username: activeProfile.username,
                          })
                        }
                      >
                        {t('profile.publicView')}
                      </button>
                      <button
                        type="button"
                        className="primary-button panel-submit"
                        onClick={() => {
                          if (myProfile) syncEditForm(myProfile)
                          setEditingGoal(false)
                          setEditing((current) => !current)
                        }}
                      >
                        {editing ? t('profile.closeEdit') : t('profile.editProfile')}
                      </button>
                    </div>
                  )}
                </div>

                {activeProfile.bio ? (
                  <p className="profile-bio">{activeProfile.bio}</p>
                ) : (
                  target.mode === 'me' && (
                    <p className="synopsis-placeholder">{t('profile.bioPlaceholderHint')}</p>
                  )
                )}

                <div className="detail-meta-chips">
                  {activeProfile.favorite_genre && (
                    <span>
                      {t('profile.favoriteGenreChip', { genre: activeProfile.favorite_genre })}
                    </span>
                  )}
                  <span>
                    {t('profile.memberSince', {
                      date: formatDate(activeProfile.created_at, locale),
                    })}
                  </span>
                  {target.mode === 'me' && (
                    <span>
                      {activeProfile.is_public
                        ? t('profile.publicBadge')
                        : t('profile.privateBadge')}
                    </span>
                  )}
                  {target.mode === 'me' && myProfile && <span>{myProfile.email}</span>}
                </div>
              </div>
            </section>

            {target.mode === 'me' && editing && (
              <form className="detail-panel" onSubmit={handleSaveProfile}>
                <h3>{t('profile.editProfile')}</h3>
                <div className="row g-2">
                  <div className="col-12 col-sm-6">
                    <label className="detail-field">
                      <span>{t('auth.username')}</span>
                      <input
                        value={usernameInput}
                        onChange={(event) => setUsernameInput(event.target.value)}
                        minLength={3}
                        maxLength={50}
                        required
                      />
                    </label>
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="detail-field">
                      <span>{t('profile.displayName')}</span>
                      <input
                        value={displayNameInput}
                        onChange={(event) => setDisplayNameInput(event.target.value)}
                        maxLength={80}
                        placeholder={t('profile.displayNamePlaceholder')}
                      />
                    </label>
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="detail-field">
                      <span>{t('profile.favoriteGenre')}</span>
                      <input
                        value={favoriteGenreInput}
                        onChange={(event) => setFavoriteGenreInput(event.target.value)}
                        maxLength={60}
                        placeholder={t('profile.favoriteGenrePlaceholder')}
                      />
                    </label>
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="detail-field">
                      <span>{t('profile.annualGoal', { year: CURRENT_YEAR })}</span>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={goalInput}
                        onChange={(event) => setGoalInput(event.target.value)}
                        placeholder={t('profile.annualGoalPlaceholder')}
                      />
                    </label>
                  </div>
                  <div className="col-12">
                    <label className="detail-field">
                      <span>{t('profile.bio')}</span>
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={bioInput}
                        onChange={(event) => setBioInput(event.target.value)}
                        placeholder={t('profile.bioPlaceholder')}
                      />
                    </label>
                  </div>
                </div>

                <div className="review-form-footer">
                  <label className="checkbox-field">
                    <input
                      type="checkbox"
                      checked={isPublicInput}
                      onChange={(event) => setIsPublicInput(event.target.checked)}
                    />
                    <span>{t('profile.publicCheckbox')}</span>
                  </label>
                  <div className="panel-actions">
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        if (myProfile) syncEditForm(myProfile)
                        setEditing(false)
                      }}
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      className="primary-button panel-submit"
                      disabled={saving}
                    >
                      {saving ? t('common.saving') : t('detail.saveChanges')}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {target.mode === 'me' ? (
              <section className="goal-card">
                {editingGoal ? (
                  <form className="goal-edit-form" onSubmit={handleSaveGoal}>
                    <span className="section-kicker">
                      {t('profile.goalKicker', { year: CURRENT_YEAR })}
                    </span>
                    <label className="detail-field">
                      <span>{t('profile.annualGoal', { year: CURRENT_YEAR })}</span>
                      <input
                        ref={goalQuickInputRef}
                        type="number"
                        min={1}
                        max={1000}
                        value={goalInput}
                        onChange={(event) => {
                          goalTouchedRef.current = true
                          setGoalInput(event.target.value)
                        }}
                        placeholder={t('profile.annualGoalPlaceholder')}
                      />
                    </label>
                    <p className="panel-hint">{t('profile.goalHint')}</p>
                    <div className="goal-edit-actions">
                      {goal !== null && (
                        <button
                          type="button"
                          className="card-link-button"
                          disabled={saving}
                          onClick={() => void saveAnnualGoal(null)}
                        >
                          {t('profile.goalRemove')}
                        </button>
                      )}
                      <div className="panel-actions">
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            goalTouchedRef.current = false
                            setGoalInput(goal ? String(goal) : '')
                            setEditingGoal(false)
                            setError('')
                          }}
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="submit"
                          className="primary-button panel-submit"
                          disabled={saving}
                        >
                          {saving ? t('common.saving') : t('profile.goalSave')}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : goal !== null && goalPercent !== null ? (
                  <>
                    <div className="goal-card-top">
                      <div>
                        <span className="section-kicker">
                          {t('profile.goalKicker', { year: CURRENT_YEAR })}
                        </span>
                        <h3>
                          {t('profile.goalProgress', { finished: finishedThisYear, goal })}
                        </h3>
                      </div>
                      <strong className="goal-percent">{goalPercent}%</strong>
                    </div>
                    <div className="progress-track goal-track" aria-hidden="true">
                      <div className="progress-fill" style={{ width: `${goalPercent}%` }} />
                    </div>
                    <div className="home-goal-footer">
                      <span />
                      <button
                        type="button"
                        className="card-link-button"
                        onClick={openGoalEditor}
                      >
                        {t('home.editGoal')}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="section-kicker">
                      {t('profile.goalKicker', { year: CURRENT_YEAR })}
                    </span>
                    <h3>{t('home.goalUnsetTitle', { year: CURRENT_YEAR })}</h3>
                    <p className="panel-hint">{t('home.goalUnsetBody')}</p>
                    <button
                      type="button"
                      className="text-button align-self-start"
                      onClick={openGoalEditor}
                    >
                      {t('home.setGoal')}
                    </button>
                  </>
                )}
              </section>
            ) : (
              goal !== null &&
              goalPercent !== null && (
                <section className="goal-card">
                  <div className="goal-card-top">
                    <div>
                      <span className="section-kicker">
                        {t('profile.goalKicker', { year: CURRENT_YEAR })}
                      </span>
                      <h3>
                        {t('profile.goalProgress', { finished: finishedThisYear, goal })}
                      </h3>
                    </div>
                    <strong className="goal-percent">{goalPercent}%</strong>
                  </div>
                  <div className="progress-track goal-track" aria-hidden="true">
                    <div className="progress-fill" style={{ width: `${goalPercent}%` }} />
                  </div>
                </section>
              )
            )}

            <section className="stats-grid" aria-label={t('profile.statsAria')}>
              <div className="stat-card">
                <strong>{activeProfile.stats.total_books}</strong>
                <span>{t('profile.statBooks')}</span>
              </div>
              <div className="stat-card">
                <strong>{activeProfile.stats.finished}</strong>
                <span>{t('profile.statFinished')}</span>
              </div>
              <div className="stat-card">
                <strong>{activeProfile.stats.reading}</strong>
                <span>{t('profile.statReading')}</span>
              </div>
              <div className="stat-card">
                <strong>
                  {activeProfile.stats.total_pages_read.toLocaleString(locale)}
                </strong>
                <span>{t('profile.statPagesRead')}</span>
              </div>
              <div className="stat-card">
                <strong>{activeProfile.stats.total_reviews}</strong>
                <span>{t('profile.statReviews')}</span>
              </div>
              <div className="stat-card">
                <strong>
                  {activeProfile.stats.average_rating !== null
                    ? `★ ${activeProfile.stats.average_rating.toFixed(1)}`
                    : '—'}
                </strong>
                <span>{t('profile.statAverage')}</span>
              </div>
              {activeProfile.stats.total_rereads > 0 && (
                <div className="stat-card">
                  <strong>{activeProfile.stats.total_rereads}</strong>
                  <span>{t('profile.statRereads')}</span>
                </div>
              )}
            </section>

            {target.mode === 'me' && (
              <section className="detail-panel">
                <div className="synopsis-header">
                  <h3>{t('profile.securityHeading')}</h3>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setChangingPassword((current) => !current)
                      setCurrentPasswordInput('')
                      setNewPasswordInput('')
                      setConfirmPasswordInput('')
                    }}
                  >
                    {changingPassword ? t('common.cancel') : t('profile.changePassword')}
                  </button>
                </div>
                {changingPassword && (
                  <form className="row g-2" onSubmit={handleChangePassword}>
                    <div className="col-12">
                      <label className="detail-field">
                        <span>{t('profile.currentPassword')}</span>
                        <input
                          type="password"
                          value={currentPasswordInput}
                          onChange={(event) => setCurrentPasswordInput(event.target.value)}
                          autoComplete="current-password"
                          required
                        />
                      </label>
                    </div>
                    <div className="col-12 col-sm-6">
                      <label className="detail-field">
                        <span>{t('profile.newPassword')}</span>
                        <input
                          type="password"
                          minLength={8}
                          maxLength={128}
                          value={newPasswordInput}
                          onChange={(event) => setNewPasswordInput(event.target.value)}
                          autoComplete="new-password"
                          required
                        />
                      </label>
                    </div>
                    <div className="col-12 col-sm-6">
                      <label className="detail-field">
                        <span>{t('profile.confirmPassword')}</span>
                        <input
                          type="password"
                          minLength={8}
                          maxLength={128}
                          value={confirmPasswordInput}
                          onChange={(event) => setConfirmPasswordInput(event.target.value)}
                          autoComplete="new-password"
                          required
                        />
                      </label>
                    </div>
                    <div className="col-12 panel-actions">
                      <button
                        type="submit"
                        className="primary-button panel-submit"
                        disabled={saving}
                      >
                        {saving
                          ? t('profile.updatingPassword')
                          : t('profile.updatePasswordSubmit')}
                      </button>
                    </div>
                  </form>
                )}
              </section>
            )}

            {target.mode === 'me' && (
              <form className="lookup-reader-form" onSubmit={handleLookupSubmit}>
                <label className="detail-field lookup-reader-field">
                  <span>{t('profile.lookupLabel')}</span>
                  <div className="lookup-reader-row">
                    <input
                      value={lookupUsername}
                      onChange={(event) => setLookupUsername(event.target.value)}
                      placeholder={t('profile.lookupPlaceholder')}
                      maxLength={50}
                    />
                    <button
                      type="submit"
                      className="text-button"
                      disabled={!lookupUsername.trim()}
                    >
                      {t('profile.viewProfile')}
                    </button>
                  </div>
                </label>
              </form>
            )}

            {target.mode === 'public' && publicProfile && (
              <>
                {publicProfile.currently_reading.length > 0 && (
                  <section className="profile-shelf-section">
                    <h3>{t('profile.currentlyReading')}</h3>
                    <div className="row g-2">
                      {publicProfile.currently_reading.map((book) => (
                        <div className="col-12 col-sm-6" key={book.book_id}>
                          <div className="mini-book-card">
                            <BookCover book={book} />
                            <div className="mini-book-info">
                              <h4>{book.title}</h4>
                              <p>{book.author_names.join(', ') || t('common.unknownAuthor')}</p>
                              <span>
                                {book.total_pages
                                  ? `${book.current_page} / ${t('common.pagesShort', { count: book.total_pages })}`
                                  : t('common.pageNumber', { page: book.current_page })}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {publicProfile.recent_finished.length > 0 && (
                  <section className="profile-shelf-section">
                    <h3>{t('profile.recentFinished')}</h3>
                    <div className="row g-2">
                      {publicProfile.recent_finished.map((book) => (
                        <div className="col-12 col-sm-6" key={book.book_id}>
                          <div className="mini-book-card">
                            <BookCover book={book} />
                            <div className="mini-book-info">
                              <h4>{book.title}</h4>
                              <p>{book.author_names.join(', ') || t('common.unknownAuthor')}</p>
                              {book.finish_date && (
                                <span>{t('library.finishDate', { date: book.finish_date })}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {publicProfile.recent_reviews.length > 0 && (
                  <section className="profile-shelf-section">
                    <h3>{t('profile.recentReviews')}</h3>
                    <div className="reviews-list">
                      {publicProfile.recent_reviews.map((review) => {
                        const hideSpoiler =
                          review.contains_spoilers && !revealedSpoilers[review.id]
                        return (
                          <article className="review-card" key={review.id}>
                            <div className="review-card-top">
                              <div className="review-author-line">
                                <strong>{review.book_title}</strong>
                                <span className="review-date">
                                  {formatDate(review.created_at, locale)}
                                </span>
                              </div>
                              {review.rating !== null && (
                                <span className="review-stars">
                                  {'★'.repeat(review.rating)}
                                  {'☆'.repeat(5 - review.rating)}
                                </span>
                              )}
                            </div>
                            {review.content &&
                              (hideSpoiler ? (
                                <div className="spoiler-box">
                                  <span>{t('common.spoilerWarning')}</span>
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() =>
                                      setRevealedSpoilers((current) => ({
                                        ...current,
                                        [review.id]: true,
                                      }))
                                    }
                                  >
                                    {t('common.showReview')}
                                  </button>
                                </div>
                              ) : (
                                <p className="review-content">{review.content}</p>
                              ))}
                          </article>
                        )
                      })}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

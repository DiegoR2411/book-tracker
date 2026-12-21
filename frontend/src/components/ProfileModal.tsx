import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  changeMyPassword,
  getCurrentUser,
  getPublicUserProfile,
  updateMyProfile,
} from '../api/auth'
import type { PublicUserProfile, UserProfile } from '../types/api'
import { BookCover } from './BookCover'

export type ProfileTarget =
  | { mode: 'me' }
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

function formatDate(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString('es-ES', {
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
  const [myProfile, setMyProfile] = useState<UserProfile | null>(
    target.mode === 'me' ? currentUser : null,
  )
  const [publicProfile, setPublicProfile] = useState<PublicUserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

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

  function syncEditForm(profile: UserProfile) {
    setUsernameInput(profile.username)
    setDisplayNameInput(profile.display_name ?? '')
    setFavoriteGenreInput(profile.favorite_genre ?? '')
    setGoalInput(profile.annual_reading_goal ? String(profile.annual_reading_goal) : '')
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
          syncEditForm(loaded)
          onProfileUpdated(loaded)
        })
        .catch((cause: unknown) => {
          if (!active) return
          setError(cause instanceof Error ? cause.message : 'No se pudo cargar tu perfil')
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
          setError(
            cause instanceof Error
              ? cause.message
              : 'Este perfil es privado o no existe',
          )
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }

    return () => {
      active = false
    }
  }, [target, token, onProfileUpdated])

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
        setError('La meta anual debe ser un número entre 1 y 1000.')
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
      syncEditForm(updated)
      onProfileUpdated(updated)
      setEditing(false)
      setNotice('Perfil actualizado.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar tu perfil')
    } finally {
      setSaving(false)
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (newPasswordInput.length < 8) {
      setError('La nueva contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setError('Las contraseñas nuevas no coinciden.')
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
      setNotice('Contraseña actualizada correctamente.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cambiar la contraseña')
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
                ← Mi perfil
              </button>
            )}
            <span className="section-kicker">
              {target.mode === 'me' ? 'MI PERFIL DE LECTOR' : 'PERFIL DE LECTOR'}
            </span>
          </div>
          <button
            type="button"
            className="modal-close-button"
            onClick={onClose}
            aria-label="Cerrar perfil"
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
              aria-label="Cerrar mensaje"
            >
              ×
            </button>
          </div>
        )}

        {loading && !activeProfile ? (
          <div className="modal-loading">Cargando perfil...</div>
        ) : !activeProfile ? (
          <div className="detail-modal-body">
            <div className="modal-loading">
              No pudimos mostrar este perfil. Puede que no exista o que sea privado.
            </div>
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
                        Vista pública
                      </button>
                      <button
                        type="button"
                        className="primary-button panel-submit"
                        onClick={() => {
                          if (myProfile) syncEditForm(myProfile)
                          setEditing((current) => !current)
                        }}
                      >
                        {editing ? 'Cerrar edición' : 'Editar perfil'}
                      </button>
                    </div>
                  )}
                </div>

                {activeProfile.bio ? (
                  <p className="profile-bio">{activeProfile.bio}</p>
                ) : (
                  target.mode === 'me' && (
                    <p className="synopsis-placeholder">
                      Agrega una biografía y una meta anual para personalizar tu perfil.
                    </p>
                  )
                )}

                <div className="detail-meta-chips">
                  {activeProfile.favorite_genre && (
                    <span>Género favorito: {activeProfile.favorite_genre}</span>
                  )}
                  <span>Miembro desde {formatDate(activeProfile.created_at)}</span>
                  {target.mode === 'me' && (
                    <span>
                      {activeProfile.is_public ? 'Perfil público' : 'Perfil privado'}
                    </span>
                  )}
                  {target.mode === 'me' && myProfile && (
                    <span>{myProfile.email}</span>
                  )}
                </div>
              </div>
            </section>

            {target.mode === 'me' && editing && (
              <form className="detail-panel" onSubmit={handleSaveProfile}>
                <h3>Editar perfil</h3>
                <div className="row g-2">
                  <div className="col-12 col-sm-6">
                    <label className="detail-field">
                      <span>Nombre de usuario</span>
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
                      <span>Nombre visible</span>
                      <input
                        value={displayNameInput}
                        onChange={(event) => setDisplayNameInput(event.target.value)}
                        maxLength={80}
                        placeholder="Ej. Diego Regalado"
                      />
                    </label>
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="detail-field">
                      <span>Género favorito</span>
                      <input
                        value={favoriteGenreInput}
                        onChange={(event) => setFavoriteGenreInput(event.target.value)}
                        maxLength={60}
                        placeholder="Ej. Fantasía, Ciencia ficción..."
                      />
                    </label>
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="detail-field">
                      <span>Meta anual ({CURRENT_YEAR})</span>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={goalInput}
                        onChange={(event) => setGoalInput(event.target.value)}
                        placeholder="Ej. 20 libros"
                      />
                    </label>
                  </div>
                  <div className="col-12">
                    <label className="detail-field">
                      <span>Biografía</span>
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={bioInput}
                        onChange={(event) => setBioInput(event.target.value)}
                        placeholder="Cuéntanos qué te gusta leer..."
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
                    <span>Perfil público (otros lectores pueden ver tus estantes y reseñas)</span>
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
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="primary-button panel-submit"
                      disabled={saving}
                    >
                      {saving ? 'Guardando...' : 'Guardar cambios'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {goal !== null && goalPercent !== null && (
              <section className="goal-card">
                <div className="goal-card-top">
                  <div>
                    <span className="section-kicker">META DE LECTURA {CURRENT_YEAR}</span>
                    <h3>
                      {finishedThisYear} de {goal} libros terminados
                    </h3>
                  </div>
                  <strong className="goal-percent">{goalPercent}%</strong>
                </div>
                <div className="progress-track goal-track" aria-hidden="true">
                  <div className="progress-fill" style={{ width: `${goalPercent}%` }} />
                </div>
              </section>
            )}

            <section className="stats-grid" aria-label="Estadísticas de lectura">
              <div className="stat-card">
                <strong>{activeProfile.stats.total_books}</strong>
                <span>Libros</span>
              </div>
              <div className="stat-card">
                <strong>{activeProfile.stats.finished}</strong>
                <span>Terminados</span>
              </div>
              <div className="stat-card">
                <strong>{activeProfile.stats.reading}</strong>
                <span>Leyendo</span>
              </div>
              <div className="stat-card">
                <strong>
                  {activeProfile.stats.total_pages_read.toLocaleString('es-ES')}
                </strong>
                <span>Páginas leídas</span>
              </div>
              <div className="stat-card">
                <strong>{activeProfile.stats.total_reviews}</strong>
                <span>Reseñas</span>
              </div>
              <div className="stat-card">
                <strong>
                  {activeProfile.stats.average_rating !== null
                    ? `★ ${activeProfile.stats.average_rating.toFixed(1)}`
                    : '—'}
                </strong>
                <span>Promedio</span>
              </div>
              {activeProfile.stats.total_rereads > 0 && (
                <div className="stat-card">
                  <strong>{activeProfile.stats.total_rereads}</strong>
                  <span>Relecturas</span>
                </div>
              )}
            </section>

            {target.mode === 'me' && (
              <section className="detail-panel">
                <div className="synopsis-header">
                  <h3>Seguridad de la cuenta</h3>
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
                    {changingPassword ? 'Cancelar' : 'Cambiar contraseña'}
                  </button>
                </div>
                {changingPassword && (
                  <form className="row g-2" onSubmit={handleChangePassword}>
                    <div className="col-12">
                      <label className="detail-field">
                        <span>Contraseña actual</span>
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
                        <span>Nueva contraseña</span>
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
                        <span>Confirmar nueva contraseña</span>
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
                        {saving ? 'Actualizando...' : 'Actualizar contraseña'}
                      </button>
                    </div>
                  </form>
                )}
              </section>
            )}

            {target.mode === 'me' && (
              <form className="lookup-reader-form" onSubmit={handleLookupSubmit}>
                <label className="detail-field lookup-reader-field">
                  <span>Visitar perfil de otro lector</span>
                  <div className="lookup-reader-row">
                    <input
                      value={lookupUsername}
                      onChange={(event) => setLookupUsername(event.target.value)}
                      placeholder="Nombre de usuario (ej. diego)"
                      maxLength={50}
                    />
                    <button
                      type="submit"
                      className="text-button"
                      disabled={!lookupUsername.trim()}
                    >
                      Ver perfil
                    </button>
                  </div>
                </label>
              </form>
            )}

            {target.mode === 'public' && publicProfile && (
              <>
                {publicProfile.currently_reading.length > 0 && (
                  <section className="profile-shelf-section">
                    <h3>Leyendo actualmente</h3>
                    <div className="row g-2">
                      {publicProfile.currently_reading.map((book) => (
                        <div className="col-12 col-sm-6" key={book.book_id}>
                          <div className="mini-book-card">
                            <BookCover book={book} />
                            <div className="mini-book-info">
                              <h4>{book.title}</h4>
                              <p>{book.author_names.join(', ') || 'Autor desconocido'}</p>
                              <span>
                                {book.total_pages
                                  ? `${book.current_page} / ${book.total_pages} págs.`
                                  : `Página ${book.current_page}`}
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
                    <h3>Terminados recientemente</h3>
                    <div className="row g-2">
                      {publicProfile.recent_finished.map((book) => (
                        <div className="col-12 col-sm-6" key={book.book_id}>
                          <div className="mini-book-card">
                            <BookCover book={book} />
                            <div className="mini-book-info">
                              <h4>{book.title}</h4>
                              <p>{book.author_names.join(', ') || 'Autor desconocido'}</p>
                              {book.finish_date && <span>Fin: {book.finish_date}</span>}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {publicProfile.recent_reviews.length > 0 && (
                  <section className="profile-shelf-section">
                    <h3>Reseñas recientes</h3>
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
                                  {formatDate(review.created_at)}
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
                                  <span>Esta reseña contiene spoilers.</span>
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
                                    Mostrar reseña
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

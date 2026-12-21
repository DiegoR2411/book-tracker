import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  enrichLibraryEntry,
  getLibraryEntryDetail,
  removeLibraryEntry,
  startLibraryReread,
  updateLibraryDates,
  updateLibraryProgress,
  updateLibraryStatus,
} from '../api/library'
import {
  createBookReview,
  deleteBookReview,
  updateBookReview,
} from '../api/reviews'
import { orderedStatuses, statusLabels } from '../types/api'
import type {
  LibraryBookDetail,
  LibraryEntry,
  ReadingStatus,
  Review,
  User,
} from '../types/api'
import { BookCover } from './BookCover'

interface BookDetailModalProps {
  entryId: number
  token: string
  currentUser: User | null
  onClose: () => void
  onEntryUpdated: (entry: LibraryEntry) => void
  onEntryRemoved: (entryId: number, title: string) => void
  onViewUserProfile: (username: string) => void
}

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function formatDateTime(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function BookDetailModal({
  entryId,
  token,
  currentUser,
  onClose,
  onEntryUpdated,
  onEntryRemoved,
  onViewUserProfile,
}: BookDetailModalProps) {
  const [detail, setDetail] = useState<LibraryBookDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [pageInput, setPageInput] = useState('0')
  const [totalPagesInput, setTotalPagesInput] = useState('')
  const [startDateInput, setStartDateInput] = useState('')
  const [finishDateInput, setFinishDateInput] = useState('')

  const [editingReview, setEditingReview] = useState(false)
  const [ratingInput, setRatingInput] = useState<number | null>(null)
  const [contentInput, setContentInput] = useState('')
  const [spoilersInput, setSpoilersInput] = useState(false)
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<number, boolean>>({})
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [expandedSynopsis, setExpandedSynopsis] = useState(false)
  const [loadingSynopsis, setLoadingSynopsis] = useState(false)

  const todayUtc = getTodayUtcDate()

  function syncEntryFields(entry: LibraryEntry) {
    setPageInput(String(entry.current_page))
    setTotalPagesInput(entry.book.total_pages ? String(entry.book.total_pages) : '')
    setStartDateInput(entry.start_date ?? '')
    setFinishDateInput(entry.finish_date ?? '')
  }

  function syncReviewForm(review: Review | undefined) {
    if (review) {
      setRatingInput(review.rating)
      setContentInput(review.content ?? '')
      setSpoilersInput(review.contains_spoilers)
    } else {
      setRatingInput(null)
      setContentInput('')
      setSpoilersInput(false)
    }
  }

  useEffect(() => {
    let active = true

    getLibraryEntryDetail(entryId, token)
      .then((loaded) => {
        if (!active) return
        setDetail(loaded)
        syncEntryFields(loaded)
        const existing = currentUser
          ? loaded.reviews.find((review) => review.user_id === currentUser.id)
          : undefined
        syncReviewForm(existing)
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(
          cause instanceof Error
            ? cause.message
            : 'No se pudo cargar el detalle del libro',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [entryId, token, currentUser])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const myReview =
    detail && currentUser
      ? detail.reviews.find((review) => review.user_id === currentUser.id)
      : undefined

  async function handleStartReread() {
    if (!detail) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const updated = await startLibraryReread(detail.id, token)
      setDetail((current) => (current ? { ...current, ...updated } : current))
      syncEntryFields(updated)
      onEntryUpdated(updated)
      setNotice(`¡Relectura #${updated.re_read_count + 1} iniciada!`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo iniciar la relectura')
    } finally {
      setSaving(false)
    }
  }

  async function handleStatusChange(status: ReadingStatus) {
    if (!detail) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const updated = await updateLibraryStatus(detail.id, status, token)
      setDetail((current) => (current ? { ...current, ...updated } : current))
      syncEntryFields(updated)
      onEntryUpdated(updated)
      setNotice('Estado de lectura actualizado.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el estado')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveProgress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return

    let submittedTotalPages: number | null = null
    let effectiveTotalPages = detail.book.total_pages
    if (effectiveTotalPages === null) {
      const parsedTotal = Number.parseInt(totalPagesInput, 10)
      if (Number.isNaN(parsedTotal) || parsedTotal < 1 || parsedTotal > 100_000) {
        setError('Indica el total de páginas de tu edición (entre 1 y 100 000).')
        return
      }
      submittedTotalPages = parsedTotal
      effectiveTotalPages = parsedTotal
    }

    const parsedPage =
      detail.status === 'finished' && detail.book.total_pages === null
        ? effectiveTotalPages
        : Number.parseInt(pageInput, 10)

    if (Number.isNaN(parsedPage) || parsedPage < 0) {
      setError('Ingresa un número de página válido (0 o mayor).')
      return
    }
    if (parsedPage > effectiveTotalPages) {
      setError(`La página actual no puede superar las ${effectiveTotalPages} páginas del libro.`)
      return
    }

    setSaving(true)
    setError('')
    setNotice('')
    try {
      const updated = await updateLibraryProgress(
        detail.id,
        parsedPage,
        token,
        submittedTotalPages,
      )
      setDetail((current) => (current ? { ...current, ...updated } : current))
      syncEntryFields(updated)
      onEntryUpdated(updated)
      setNotice('Progreso guardado.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar el progreso')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const updated = await updateLibraryDates(
        detail.id,
        {
          start_date: startDateInput || null,
          finish_date: finishDateInput || null,
        },
        token,
      )
      setDetail((current) => (current ? { ...current, ...updated } : current))
      syncEntryFields(updated)
      onEntryUpdated(updated)
      setNotice('Fechas actualizadas.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron actualizar las fechas')
    } finally {
      setSaving(false)
    }
  }

  function buildEntryWithReviews(base: LibraryBookDetail, reviews: Review[]): LibraryBookDetail {
    const ratings = reviews
      .map((review) => review.rating)
      .filter((rating): rating is number => rating !== null)
    const averageRating =
      ratings.length > 0
        ? Math.round((ratings.reduce((sum, value) => sum + value, 0) / ratings.length) * 10) / 10
        : null
    const ownRating = currentUser
      ? (reviews.find((review) => review.user_id === currentUser.id)?.rating ?? null)
      : base.user_rating

    return {
      ...base,
      user_rating: ownRating,
      book: {
        ...base.book,
        average_rating: averageRating,
        review_count: reviews.length,
      },
      reviews,
    }
  }

  async function handleEnrichBook() {
    if (!detail) return
    setLoadingSynopsis(true)
    setError('')
    setNotice('')
    try {
      const enriched = await enrichLibraryEntry(detail.id, token)
      setDetail(enriched)
      syncEntryFields(enriched)
      onEntryUpdated(enriched)
      const stillMissingAuthor = enriched.book.author_names.length === 0
      const stillMissingSynopsis = !enriched.book.description
      if (stillMissingAuthor && stillMissingSynopsis) {
        setNotice('No se encontraron datos adicionales en Open Library ni Google Books.')
      } else {
        setNotice('Información del libro completada y guardada.')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la información')
    } finally {
      setLoadingSynopsis(false)
    }
  }

  async function handleSaveReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const normalizedContent = contentInput.trim() || null
    if (ratingInput === null && normalizedContent === null) {
      setError('Agrega una calificación (1 a 5) o un comentario para guardar tu reseña.')
      return
    }

    setSaving(true)
    setError('')
    setNotice('')
    try {
      const payload = {
        rating: ratingInput,
        content: normalizedContent,
        contains_spoilers: spoilersInput,
      }
      if (myReview) {
        const updated = await updateBookReview(detail.book.id, myReview.id, payload, token)
        const nextReviews = detail.reviews.map((item) =>
          item.id === updated.id ? updated : item,
        )
        const nextDetail = buildEntryWithReviews(detail, nextReviews)
        setDetail(nextDetail)
        onEntryUpdated(nextDetail)
        syncReviewForm(updated)
        setEditingReview(false)
        setNotice('Reseña actualizada.')
      } else {
        const created = await createBookReview(detail.book.id, payload, token)
        const nextReviews = [created, ...detail.reviews]
        const nextDetail = buildEntryWithReviews(detail, nextReviews)
        setDetail(nextDetail)
        onEntryUpdated(nextDetail)
        syncReviewForm(created)
        setEditingReview(false)
        setNotice('Reseña publicada.')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar la reseña')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteReview() {
    if (!detail || !myReview) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await deleteBookReview(detail.book.id, myReview.id, token)
      const nextReviews = detail.reviews.filter((item) => item.id !== myReview.id)
      const nextDetail = buildEntryWithReviews(detail, nextReviews)
      setDetail(nextDetail)
      onEntryUpdated(nextDetail)
      syncReviewForm(undefined)
      setEditingReview(false)
      setNotice('Reseña eliminada.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo eliminar la reseña')
    } finally {
      setSaving(false)
    }
  }

  async function handleRemoveBook() {
    if (!detail) return
    setSaving(true)
    setError('')
    try {
      await removeLibraryEntry(detail.id, token)
      onEntryRemoved(detail.id, detail.book.title)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo quitar el libro')
      setSaving(false)
    }
  }

  const totalPages = detail?.book.total_pages ?? null
  const isFinished = detail?.status === 'finished'
  const percent = detail
    ? isFinished
      ? 100
      : totalPages && totalPages > 0
        ? Math.min(100, Math.round((detail.current_page / totalPages) * 100))
        : null
    : null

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
        aria-labelledby="book-detail-title"
      >
        <div className="detail-modal-header">
          <span className="section-kicker">DETALLES DEL LIBRO</span>
          <button
            type="button"
            className="modal-close-button"
            onClick={onClose}
            aria-label="Cerrar detalles"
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

        {loading ? (
          <div className="modal-loading">Cargando información del libro...</div>
        ) : !detail ? (
          <div className="modal-loading">No se encontró la entrada solicitada.</div>
        ) : (
          <div className="detail-modal-body">
            <div className="detail-hero">
              <BookCover book={detail.book} />
              <div className="detail-hero-info">
                <div className="preview-badges">
                  <span
                    className={`status-pill ${detail.status === 'reading' && detail.re_read_count > 0 ? 'status-rereading' : `status-${detail.status}`}`}
                  >
                    {detail.status === 'reading' && detail.re_read_count > 0
                      ? `↻ Releyendo · Vuelta #${detail.re_read_count + 1}`
                      : statusLabels[detail.status]}
                  </span>
                  {detail.book.average_rating !== null && (
                    <span className="rating-pill">
                      ★ {detail.book.average_rating.toFixed(1)} ({detail.book.review_count})
                    </span>
                  )}
                </div>
                <h2 id="book-detail-title">{detail.book.title}</h2>
                <p className="detail-authors">
                  {detail.book.author_names.join(', ') || 'Autor desconocido'}
                </p>
                <div className="detail-meta-chips">
                  {detail.book.publication_year && (
                    <span>Año: {detail.book.publication_year}</span>
                  )}
                  {detail.book.total_pages && (
                    <span>{detail.book.total_pages} páginas</span>
                  )}
                  {detail.book.isbn && <span>ISBN: {detail.book.isbn}</span>}
                  {detail.book.language && (
                    <span>Idioma: {detail.book.language.toUpperCase()}</span>
                  )}
                  {detail.re_read_count > 0 && (
                    <span>Relecturas: {detail.re_read_count}</span>
                  )}
                  <span>Agregado: {formatDateTime(detail.added_at)}</span>
                </div>

                <div className="detail-hero-controls">
                  <label className="detail-inline-field">
                    <span>Estado</span>
                    <select
                      value={detail.status}
                      disabled={saving}
                      onChange={(event) =>
                        handleStatusChange(event.target.value as ReadingStatus)
                      }
                    >
                      {orderedStatuses.map((status) => (
                        <option key={status} value={status}>
                          {statusLabels[status]}
                        </option>
                      ))}
                    </select>
                  </label>

                  {detail.status === 'finished' && (
                    <button
                      type="button"
                      className="text-button"
                      disabled={saving}
                      onClick={handleStartReread}
                    >
                      ↻ Volver a leer
                    </button>
                  )}

                  {confirmRemove ? (
                    <div className="detail-confirm-remove">
                      <span>¿Quitar de tu biblioteca?</span>
                      <button
                        type="button"
                        className="danger-button"
                        disabled={saving}
                        onClick={handleRemoveBook}
                      >
                        Sí, quitar
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setConfirmRemove(false)}
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="text-button danger-outline-button"
                      onClick={() => setConfirmRemove(true)}
                    >
                      Quitar de mi biblioteca
                    </button>
                  )}
                </div>
              </div>
            </div>

            <section className="synopsis-section">
              <div className="synopsis-header">
                <h3>Sinopsis</h3>
                {!detail.book.description && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={loadingSynopsis}
                    onClick={handleEnrichBook}
                  >
                    {loadingSynopsis ? 'Buscando...' : 'Completar datos'}
                  </button>
                )}
              </div>
              {detail.book.description ? (
                <>
                  <p className="synopsis-text">
                    {detail.book.description.length > 420 && !expandedSynopsis
                      ? `${detail.book.description.slice(0, 420).trimEnd()}…`
                      : detail.book.description}
                  </p>
                  {detail.book.description.length > 420 && (
                    <button
                      type="button"
                      className="card-link-button"
                      onClick={() => setExpandedSynopsis((current) => !current)}
                    >
                      {expandedSynopsis ? 'Ver menos' : 'Leer sinopsis completa'}
                    </button>
                  )}
                </>
              ) : (
                <p className="synopsis-placeholder">
                  Sin sinopsis guardada todavía para este libro.
                </p>
              )}
            </section>

            <div className="detail-panels row g-3">
              <div className="col-12 col-md-6">
                <form className="detail-panel h-100" onSubmit={handleSaveProgress}>
                  <h3>Progreso de lectura</h3>
                  <p className="panel-hint">
                    {totalPages === null
                      ? 'Este libro no tiene total de páginas registrado. Indícalo para calcular tu progreso y sumarlo a tus páginas leídas.'
                      : 'Actualizar páginas inicia la lectura automáticamente si el libro está pendiente, en pausa o abandonado.'}
                  </p>
                  {percent !== null && (
                    <div className="progress-block">
                      <div className="progress-meta">
                        <span>
                          {totalPages
                            ? `${isFinished ? totalPages : detail.current_page} / ${totalPages} págs.`
                            : 'Completado'}
                        </span>
                        <span>{percent}%</span>
                      </div>
                      <div className="progress-track" aria-hidden="true">
                        <div className="progress-fill" style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  )}
                  {totalPages === null && (
                    <label className="detail-field">
                      <span>Total de páginas de tu edición</span>
                      <input
                        type="number"
                        min={1}
                        max={100_000}
                        value={totalPagesInput}
                        onChange={(event) => setTotalPagesInput(event.target.value)}
                        placeholder="Ej. 200"
                        required
                      />
                    </label>
                  )}
                  {!(isFinished && totalPages === null) && (
                    <label className="detail-field">
                      <span>
                        Página actual
                        {totalPages
                          ? ` (máx. ${totalPages})`
                          : totalPagesInput
                            ? ` (máx. ${totalPagesInput})`
                            : ''}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={
                          totalPages ??
                          (Number.parseInt(totalPagesInput, 10) || undefined)
                        }
                        value={pageInput}
                        onChange={(event) => setPageInput(event.target.value)}
                        required
                      />
                    </label>
                  )}
                  <div className="panel-actions">
                    <button type="submit" className="primary-button panel-submit" disabled={saving}>
                      {isFinished && totalPages === null
                        ? 'Guardar total de páginas'
                        : 'Guardar progreso'}
                    </button>
                  </div>
                </form>
              </div>

              <div className="col-12 col-md-6">
                <form className="detail-panel h-100" onSubmit={handleSaveDates}>
                  <h3>Fechas de lectura</h3>
                  <p className="panel-hint">
                    Corrige manualmente las fechas. Deben ser coherentes con el estado
                    actual y no pueden estar en el futuro.
                  </p>
                  <div className="date-fields-grid">
                    <label className="detail-field">
                      <span>Inicio</span>
                      <input
                        type="date"
                        max={todayUtc}
                        value={startDateInput}
                        onChange={(event) => setStartDateInput(event.target.value)}
                      />
                    </label>
                    <label className="detail-field">
                      <span>Finalización</span>
                      <input
                        type="date"
                        max={todayUtc}
                        value={finishDateInput}
                        onChange={(event) => setFinishDateInput(event.target.value)}
                      />
                    </label>
                  </div>
                  <div className="panel-actions">
                    <button
                      type="button"
                      className="text-button"
                      disabled={saving}
                      onClick={() => {
                        setStartDateInput('')
                        setFinishDateInput('')
                      }}
                    >
                      Limpiar
                    </button>
                    <button type="submit" className="primary-button panel-submit" disabled={saving}>
                      Guardar fechas
                    </button>
                  </div>
                </form>
              </div>
            </div>

            <section className="detail-reviews">
              <div className="detail-reviews-header">
                <div>
                  <h3>Reseñas</h3>
                  <span>
                    {detail.reviews.length === 1
                      ? '1 reseña en el catálogo'
                      : `${detail.reviews.length} reseñas en el catálogo`}
                  </span>
                </div>
                {myReview && !editingReview && (
                  <div className="review-owner-actions">
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        syncReviewForm(myReview)
                        setEditingReview(true)
                      }}
                    >
                      Editar mi reseña
                    </button>
                    <button
                      type="button"
                      className="text-button danger-outline-button"
                      disabled={saving}
                      onClick={handleDeleteReview}
                    >
                      Eliminar
                    </button>
                  </div>
                )}
              </div>

              {(!myReview || editingReview) && (
                <form className="review-form" onSubmit={handleSaveReview}>
                  <div className="rating-row">
                    <span>Calificación</span>
                    <div className="star-picker" role="group" aria-label="Calificación de 1 a 5 estrellas">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={`star-button ${ratingInput !== null && value <= ratingInput ? 'active' : ''}`}
                          aria-label={`${value} ${value === 1 ? 'estrella' : 'estrellas'}`}
                          aria-pressed={ratingInput === value}
                          onClick={() =>
                            setRatingInput((current) => (current === value ? null : value))
                          }
                        >
                          ★
                        </button>
                      ))}
                      {ratingInput !== null && (
                        <button
                          type="button"
                          className="muted-link-button"
                          onClick={() => setRatingInput(null)}
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="detail-field">
                    <span>Comentario</span>
                    <textarea
                      rows={3}
                      maxLength={5000}
                      value={contentInput}
                      onChange={(event) => setContentInput(event.target.value)}
                      placeholder="¿Qué te pareció este libro?"
                    />
                  </label>

                  <div className="review-form-footer">
                    <label className="checkbox-field">
                      <input
                        type="checkbox"
                        checked={spoilersInput}
                        onChange={(event) => setSpoilersInput(event.target.checked)}
                      />
                      <span>Contiene spoilers</span>
                    </label>
                    <div className="panel-actions">
                      {editingReview && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            syncReviewForm(myReview)
                            setEditingReview(false)
                          }}
                        >
                          Cancelar
                        </button>
                      )}
                      <button
                        type="submit"
                        className="primary-button panel-submit"
                        disabled={saving}
                      >
                        {myReview ? 'Guardar cambios' : 'Publicar reseña'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {detail.reviews.length === 0 ? (
                <p className="empty-reviews">
                  Todavía no hay reseñas para este libro. ¡Sé el primero en opinar!
                </p>
              ) : (
                <div className="reviews-list">
                  {detail.reviews.map((review) => {
                    const isMine = currentUser?.id === review.user_id
                    const hideSpoiler =
                      review.contains_spoilers && !revealedSpoilers[review.id]

                    return (
                      <article className="review-card" key={review.id}>
                        <div className="review-card-top">
                          <div className="review-author-line">
                            <button
                              type="button"
                              className="author-profile-link"
                              onClick={() => onViewUserProfile(review.username)}
                            >
                              {review.username}
                            </button>
                            {isMine && <span className="mine-badge">Tú</span>}
                            <span className="review-date">
                              {formatDateTime(review.created_at)}
                            </span>
                          </div>
                          {review.rating !== null && (
                            <span
                              className="review-stars"
                              aria-label={`${review.rating} de 5 estrellas`}
                            >
                              {'★'.repeat(review.rating)}
                              {'☆'.repeat(5 - review.rating)}
                            </span>
                          )}
                        </div>

                        {review.content && (
                          hideSpoiler ? (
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
                          )
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

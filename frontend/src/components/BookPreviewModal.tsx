import { useEffect, useState } from 'react'
import { getCatalogBookPreview } from '../api/library'
import { orderedStatuses, statusLabels } from '../types/api'
import type { BookPreview, OpenLibraryBook, ReadingStatus } from '../types/api'
import { BookCover } from './BookCover'

interface BookPreviewModalProps {
  book: OpenLibraryBook
  token: string
  inLibraryEntryId: number | null
  busy: boolean
  onClose: () => void
  onAddBook: (
    book: OpenLibraryBook,
    status: ReadingStatus,
    totalPages?: number | null,
  ) => Promise<void>
  onOpenLibraryEntry: (entryId: number) => void
  onViewUserProfile: (username: string) => void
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

export function BookPreviewModal({
  book,
  token,
  inLibraryEntryId,
  busy,
  onClose,
  onAddBook,
  onOpenLibraryEntry,
  onViewUserProfile,
}: BookPreviewModalProps) {
  const [preview, setPreview] = useState<BookPreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [expandedSynopsis, setExpandedSynopsis] = useState(false)
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<number, boolean>>({})
  const [selectedStatus, setSelectedStatus] = useState<ReadingStatus>('want_to_read')
  const [totalPagesInput, setTotalPagesInput] = useState('')

  useEffect(() => {
    let active = true

    getCatalogBookPreview(book.open_library_id, token)
      .then((loaded) => {
        if (!active) return
        setPreview(loaded)
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(
          cause instanceof Error
            ? cause.message
            : 'No se pudo cargar la sinopsis del libro',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [book.open_library_id, token])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const display = preview ?? book
  const resolvedEntryId = inLibraryEntryId ?? preview?.library_entry_id ?? null
  const isInLibrary = resolvedEntryId !== null || Boolean(preview?.in_library)
  const description = preview?.description ?? null
  const isLongDescription = Boolean(description && description.length > 420)
  const visibleDescription =
    description && isLongDescription && !expandedSynopsis
      ? `${description.slice(0, 420).trimEnd()}…`
      : description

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
        aria-labelledby="book-preview-title"
      >
        <div className="detail-modal-header">
          <span className="section-kicker">VISTA PREVIA DEL LIBRO</span>
          <button
            type="button"
            className="modal-close-button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
          >
            ×
          </button>
        </div>

        {error && (
          <div className="feedback modal-feedback feedback-error" role="status">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} aria-label="Cerrar mensaje">
              ×
            </button>
          </div>
        )}

        <div className="detail-modal-body">
          <div className="detail-hero">
            <BookCover book={display} />
            <div className="detail-hero-info">
              <div className="preview-badges">
                <span className="status-pill">
                  {display.publication_year ?? 'Edición abierta'}
                </span>
                {preview?.average_rating !== null && preview?.average_rating !== undefined && (
                  <span className="rating-pill">
                    ★ {preview.average_rating.toFixed(1)} ({preview.review_count})
                  </span>
                )}
              </div>
              <h2 id="book-preview-title">{display.title}</h2>
              <p className="detail-authors">
                {display.author_names.join(', ') || 'Autor desconocido'}
              </p>

              <div className="detail-meta-chips">
                {display.total_pages && <span>{display.total_pages} páginas</span>}
                {display.isbn && <span>ISBN: {display.isbn}</span>}
                {display.language && <span>Idioma: {display.language.toUpperCase()}</span>}
              </div>

              {preview && preview.subjects.length > 0 && (
                <div className="subject-chips" aria-label="Temas y géneros">
                  {preview.subjects.map((subject) => (
                    <span key={subject}>{subject}</span>
                  ))}
                </div>
              )}

              <div className="detail-hero-controls">
                {isInLibrary ? (
                  <button
                    type="button"
                    className="primary-button panel-submit"
                    onClick={() => {
                      if (resolvedEntryId !== null) onOpenLibraryEntry(resolvedEntryId)
                    }}
                    disabled={resolvedEntryId === null}
                  >
                    ✓ En tu biblioteca · Abrir detalles
                  </button>
                ) : (
                  <div className="preview-add-controls">
                    <label className="detail-inline-field">
                      <span>Estado inicial</span>
                      <select
                        value={selectedStatus}
                        disabled={busy}
                        onChange={(event) =>
                          setSelectedStatus(event.target.value as ReadingStatus)
                        }
                      >
                        {orderedStatuses.map((status) => (
                          <option key={status} value={status}>
                            {statusLabels[status]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!loading && display.total_pages === null && (
                      <label className="detail-inline-field">
                        <span>Páginas (opcional)</span>
                        <input
                          type="number"
                          className="preview-pages-input"
                          min={1}
                          max={100_000}
                          value={totalPagesInput}
                          onChange={(event) => setTotalPagesInput(event.target.value)}
                          placeholder="Ej. 200"
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      className="primary-button panel-submit"
                      disabled={busy}
                      onClick={() => {
                        const parsed = Number.parseInt(totalPagesInput.trim(), 10)
                        const totalPages =
                          !Number.isNaN(parsed) && parsed >= 1 && parsed <= 100_000
                            ? parsed
                            : null
                        onAddBook(book, selectedStatus, totalPages)
                      }}
                    >
                      {busy ? 'Añadiendo...' : '+ Añadir a mi biblioteca'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <section className="synopsis-section">
            <h3>Sinopsis</h3>
            {loading ? (
              <p className="synopsis-placeholder">Cargando sinopsis desde Open Library...</p>
            ) : visibleDescription ? (
              <>
                <p className="synopsis-text">{visibleDescription}</p>
                {isLongDescription && (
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
                Open Library no tiene una sinopsis disponible para esta obra.
              </p>
            )}
          </section>

          {preview && preview.reviews.length > 0 && (
            <section className="detail-reviews">
              <div className="detail-reviews-header">
                <div>
                  <h3>Reseñas de lectores</h3>
                  <span>
                    {preview.reviews.length === 1
                      ? '1 reseña en BookTracker'
                      : `${preview.reviews.length} reseñas en BookTracker`}
                  </span>
                </div>
              </div>
              <div className="reviews-list">
                {preview.reviews.map((review) => {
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
        </div>
      </div>
    </div>
  )
}

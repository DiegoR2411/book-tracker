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
import {
  createReadingNote,
  deleteReadingNote,
  setEntryShelves,
  updateReadingNote,
} from '../api/shelves'
import { useI18n } from '../i18n/useI18n'
import { orderedStatuses } from '../types/api'
import type {
  LibraryBookDetail,
  LibraryEntry,
  ReadingNote,
  ReadingStatus,
  Review,
  Shelf,
  User,
} from '../types/api'
import { BookCover } from './BookCover'

interface BookDetailModalProps {
  entryId: number
  token: string
  currentUser: User | null
  shelves?: Shelf[]
  onCreateShelf?: (name: string, color: string) => Promise<Shelf | null>
  onClose: () => void
  onEntryUpdated: (entry: LibraryEntry) => void
  onEntryRemoved: (entryId: number, title: string) => void
  onViewUserProfile: (username: string) => void
}

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function formatDateTime(iso: string, locale: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function BookDetailModal({
  entryId,
  token,
  currentUser,
  shelves = [],
  onCreateShelf,
  onClose,
  onEntryUpdated,
  onEntryRemoved,
  onViewUserProfile,
}: BookDetailModalProps) {
  const { locale, t, getStatusLabel } = useI18n()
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
  const [quickShelfName, setQuickShelfName] = useState('')
  const [noteContent, setNoteContent] = useState('')
  const [notePage, setNotePage] = useState('')
  const [noteIsQuote, setNoteIsQuote] = useState(false)
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null)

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
        setError(cause instanceof Error ? cause.message : t('detail.loadError'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      setNotice(t('detail.rereadNotice', { cycle: updated.re_read_count + 1 }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.rereadError'))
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
      setNotice(t('detail.statusUpdated'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.statusError'))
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
        setError(t('detail.invalidTotalPages'))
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
      setError(t('detail.invalidCurrentPage'))
      return
    }
    if (parsedPage > effectiveTotalPages) {
      setError(t('detail.pageExceedsTotal', { total: effectiveTotalPages }))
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
      setNotice(t('detail.progressSaved'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.progressError'))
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
      setNotice(t('detail.datesSaved'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('detail.datesError'))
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
        setNotice(t('detail.enrichNotFound'))
      } else {
        setNotice(t('detail.enrichSuccess'))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('detail.enrichError'))
    } finally {
      setLoadingSynopsis(false)
    }
  }

  async function handleSaveReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const normalizedContent = contentInput.trim() || null
    if (ratingInput === null && normalizedContent === null) {
      setError(t('detail.reviewRequired'))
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
        setNotice(t('detail.reviewUpdated'))
      } else {
        const created = await createBookReview(detail.book.id, payload, token)
        const nextReviews = [created, ...detail.reviews]
        const nextDetail = buildEntryWithReviews(detail, nextReviews)
        setDetail(nextDetail)
        onEntryUpdated(nextDetail)
        syncReviewForm(created)
        setEditingReview(false)
        setNotice(t('detail.reviewPublished'))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('detail.reviewSaveError'))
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
      setNotice(t('detail.reviewDeleted'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('detail.reviewDeleteError'))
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
      setError(cause instanceof Error ? cause.message : t('feedback.bookRemoveError'))
      setSaving(false)
    }
  }

  async function handleToggleShelf(shelfId: number) {
    if (!detail) return
    const currentIds = (detail.shelves ?? []).map((tag) => tag.id)
    const nextIds = currentIds.includes(shelfId)
      ? currentIds.filter((id) => id !== shelfId)
      : [...currentIds, shelfId]
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const updated = await setEntryShelves(detail.id, nextIds, token)
      setDetail((current) => (current ? { ...current, ...updated } : current))
      onEntryUpdated(updated)
      setNotice(t('shelves.updated'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('shelves.updateError'))
    } finally {
      setSaving(false)
    }
  }

  async function handleQuickCreateShelf(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail || !onCreateShelf) return
    const cleaned = quickShelfName.trim()
    if (!cleaned) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const created = await onCreateShelf(cleaned, '#2c528c')
      if (created) {
        const nextIds = [...(detail.shelves ?? []).map((tag) => tag.id), created.id]
        const updated = await setEntryShelves(detail.id, nextIds, token)
        setDetail((current) => (current ? { ...current, ...updated } : current))
        onEntryUpdated(updated)
        setQuickShelfName('')
        setNotice(t('shelves.updated'))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('shelves.createError'))
    } finally {
      setSaving(false)
    }
  }

  function startEditNote(note: ReadingNote) {
    setEditingNoteId(note.id)
    setNoteContent(note.content)
    setNotePage(note.page_number !== null ? String(note.page_number) : '')
    setNoteIsQuote(note.is_quote)
  }

  function resetNoteForm() {
    setEditingNoteId(null)
    setNoteContent('')
    setNotePage('')
    setNoteIsQuote(false)
  }

  async function handleSaveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const cleaned = noteContent.trim()
    if (!cleaned) return
    const parsedPage = notePage.trim() ? Number.parseInt(notePage, 10) : null
    if (parsedPage !== null && (Number.isNaN(parsedPage) || parsedPage < 0)) {
      setError(t('detail.invalidCurrentPage'))
      return
    }

    setSaving(true)
    setError('')
    setNotice('')
    try {
      const payload = {
        content: cleaned,
        page_number: parsedPage,
        is_quote: noteIsQuote,
      }
      if (editingNoteId !== null) {
        const updated = await updateReadingNote(detail.id, editingNoteId, payload, token)
        setDetail((current) =>
          current
            ? {
                ...current,
                notes: (current.notes ?? []).map((item) =>
                  item.id === updated.id ? updated : item,
                ),
              }
            : current,
        )
        resetNoteForm()
        setNotice(t('notes.updated'))
      } else {
        const created = await createReadingNote(detail.id, payload, token)
        setDetail((current) =>
          current
            ? {
                ...current,
                notes: [created, ...(current.notes ?? [])],
              }
            : current,
        )
        resetNoteForm()
        setNotice(t('notes.saved'))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('notes.saveError'))
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteNote(noteId: number) {
    if (!detail) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await deleteReadingNote(detail.id, noteId, token)
      setDetail((current) =>
        current
          ? {
              ...current,
              notes: (current.notes ?? []).filter((item) => item.id !== noteId),
            }
          : current,
      )
      if (editingNoteId === noteId) resetNoteForm()
      setNotice(t('notes.deleted'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('notes.deleteError'))
    } finally {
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
          <span className="section-kicker">{t('detail.kicker')}</span>
          <button
            type="button"
            className="modal-close-button"
            onClick={onClose}
            aria-label={t('detail.closeAria')}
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

        {loading ? (
          <div className="modal-loading">{t('detail.loading')}</div>
        ) : !detail ? (
          <div className="modal-loading">{t('detail.notFound')}</div>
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
                      ? t('reread.rereadingCycle', { cycle: detail.re_read_count + 1 })
                      : getStatusLabel(detail.status)}
                  </span>
                  {detail.book.average_rating !== null && (
                    <span className="rating-pill">
                      ★ {detail.book.average_rating.toFixed(1)} ({detail.book.review_count})
                    </span>
                  )}
                </div>
                <h2 id="book-detail-title">{detail.book.title}</h2>
                <p className="detail-authors">
                  {detail.book.author_names.join(', ') || t('common.unknownAuthor')}
                </p>
                <div className="detail-meta-chips">
                  {detail.book.publication_year && (
                    <span>{t('detail.year', { year: detail.book.publication_year })}</span>
                  )}
                  {detail.book.total_pages && (
                    <span>{t('common.pagesFull', { count: detail.book.total_pages })}</span>
                  )}
                  {detail.book.isbn && <span>ISBN: {detail.book.isbn}</span>}
                  {detail.book.language && (
                    <span>
                      {t('preview.language', { lang: detail.book.language.toUpperCase() })}
                    </span>
                  )}
                  {detail.re_read_count > 0 && (
                    <span>{t('detail.rereads', { count: detail.re_read_count })}</span>
                  )}
                  <span>
                    {t('detail.added', { date: formatDateTime(detail.added_at, locale) })}
                  </span>
                </div>

                <div className="detail-hero-controls">
                  <label className="detail-inline-field">
                    <span>{t('detail.statusLabel')}</span>
                    <select
                      value={detail.status}
                      disabled={saving}
                      onChange={(event) =>
                        handleStatusChange(event.target.value as ReadingStatus)
                      }
                    >
                      {orderedStatuses.map((status) => (
                        <option key={status} value={status}>
                          {getStatusLabel(status)}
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
                      {t('common.rereadAction')}
                    </button>
                  )}

                  {confirmRemove ? (
                    <div className="detail-confirm-remove">
                      <span>{t('detail.confirmRemoveQuestion')}</span>
                      <button
                        type="button"
                        className="danger-button"
                        disabled={saving}
                        onClick={handleRemoveBook}
                      >
                        {t('detail.confirmRemoveYes')}
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setConfirmRemove(false)}
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="text-button danger-outline-button"
                      onClick={() => setConfirmRemove(true)}
                    >
                      {t('detail.removeFromLibrary')}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <section className="synopsis-section">
              <div className="synopsis-header">
                <h3>{t('preview.synopsis')}</h3>
                {!detail.book.description && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={loadingSynopsis}
                    onClick={handleEnrichBook}
                  >
                    {loadingSynopsis ? t('library.searching') : t('detail.completeData')}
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
                      {expandedSynopsis ? t('preview.readLess') : t('preview.readMore')}
                    </button>
                  )}
                </>
              ) : (
                <p className="synopsis-placeholder">{t('detail.synopsisEmpty')}</p>
              )}
            </section>

            {(shelves.length > 0 || onCreateShelf) && (
              <section className="detail-panel detail-shelves-section">
                <div>
                  <h3>{t('shelves.bookHeading')}</h3>
                  <p className="panel-hint">
                    {shelves.length > 0 ? t('shelves.bookHint') : t('shelves.bookEmpty')}
                  </p>
                </div>
                {shelves.length > 0 && (
                  <div className="detail-shelves-list">
                    {shelves.map((shelf) => {
                      const assigned = (detail.shelves ?? []).some(
                        (tag) => tag.id === shelf.id,
                      )
                      return (
                        <button
                          key={shelf.id}
                          type="button"
                          className={`shelf-pill ${assigned ? 'active' : ''}`}
                          disabled={saving}
                          aria-pressed={assigned}
                          onClick={() => handleToggleShelf(shelf.id)}
                        >
                          <i
                            className="shelf-dot"
                            style={{ backgroundColor: shelf.color }}
                            aria-hidden="true"
                          />
                          <span>{shelf.name}</span>
                          {assigned && <span aria-hidden="true">✓</span>}
                        </button>
                      )
                    })}
                  </div>
                )}
                {onCreateShelf && (
                  <form
                    className="detail-quick-shelf-form"
                    onSubmit={handleQuickCreateShelf}
                  >
                    <input
                      type="text"
                      maxLength={50}
                      value={quickShelfName}
                      onChange={(event) => setQuickShelfName(event.target.value)}
                      placeholder={t('shelves.namePlaceholder')}
                      aria-label={t('shelves.nameAria')}
                    />
                    <button
                      type="submit"
                      className="text-button"
                      disabled={saving || !quickShelfName.trim()}
                    >
                      {t('shelves.newButton')}
                    </button>
                  </form>
                )}
              </section>
            )}

            <div className="detail-panels row g-3">
              <div className="col-12 col-md-6">
                <form className="detail-panel h-100" onSubmit={handleSaveProgress}>
                  <h3>{t('detail.progressHeading')}</h3>
                  <p className="panel-hint">
                    {totalPages === null
                      ? t('detail.progressMissingHint')
                      : t('detail.progressHint')}
                  </p>
                  {percent !== null && (
                    <div className="progress-block">
                      <div className="progress-meta">
                        <span>
                          {totalPages
                            ? `${isFinished ? totalPages : detail.current_page} / ${t('common.pagesShort', { count: totalPages })}`
                            : t('common.completed')}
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
                      <span>{t('detail.totalPagesLabel')}</span>
                      <input
                        type="number"
                        min={1}
                        max={100_000}
                        value={totalPagesInput}
                        onChange={(event) => setTotalPagesInput(event.target.value)}
                        placeholder={t('preview.pagesPlaceholder')}
                        required
                      />
                    </label>
                  )}
                  {!(isFinished && totalPages === null) && (
                    <label className="detail-field">
                      <span>
                        {t('detail.currentPageLabel')}
                        {totalPages
                          ? t('detail.maxPagesSuffix', { max: totalPages })
                          : totalPagesInput
                            ? t('detail.maxPagesSuffix', { max: totalPagesInput })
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
                        ? t('detail.saveTotalPages')
                        : t('detail.saveProgress')}
                    </button>
                  </div>
                </form>
              </div>

              <div className="col-12 col-md-6">
                <form className="detail-panel h-100" onSubmit={handleSaveDates}>
                  <h3>{t('detail.datesHeading')}</h3>
                  <p className="panel-hint">{t('detail.datesHint')}</p>
                  <div className="date-fields-grid">
                    <label className="detail-field">
                      <span>{t('detail.startLabel')}</span>
                      <input
                        type="date"
                        max={todayUtc}
                        value={startDateInput}
                        onChange={(event) => setStartDateInput(event.target.value)}
                      />
                    </label>
                    <label className="detail-field">
                      <span>{t('detail.finishLabel')}</span>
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
                      {t('detail.clearDates')}
                    </button>
                    <button type="submit" className="primary-button panel-submit" disabled={saving}>
                      {t('detail.saveDates')}
                    </button>
                  </div>
                </form>
              </div>
            </div>

            <section className="detail-notes-section">
              <div className="detail-reviews-header">
                <div>
                  <h3>{t('notes.heading')}</h3>
                  <span>
                    {(detail.notes ?? []).length === 0
                      ? t('notes.privacyHint')
                      : (detail.notes ?? []).length === 1
                        ? t('notes.countOne')
                        : t('notes.countMany', { count: (detail.notes ?? []).length })}
                  </span>
                </div>
              </div>

              <form className="review-form" onSubmit={handleSaveNote}>
                <div className="note-form-top">
                  <div className="view-toggle" role="group" aria-label={t('notes.heading')}>
                    <button
                      type="button"
                      className={`view-toggle-button ${!noteIsQuote ? 'active' : ''}`}
                      aria-pressed={!noteIsQuote}
                      onClick={() => setNoteIsQuote(false)}
                    >
                      {t('notes.typeNote')}
                    </button>
                    <button
                      type="button"
                      className={`view-toggle-button ${noteIsQuote ? 'active' : ''}`}
                      aria-pressed={noteIsQuote}
                      onClick={() => setNoteIsQuote(true)}
                    >
                      “{t('notes.typeQuote')}”
                    </button>
                  </div>
                  <label className="note-page-inline">
                    <span>{t('notes.pageOptional')}</span>
                    <input
                      type="number"
                      min={0}
                      max={100_000}
                      value={notePage}
                      onChange={(event) => setNotePage(event.target.value)}
                      placeholder={t('notes.pagePlaceholder')}
                    />
                  </label>
                </div>

                <textarea
                  rows={2}
                  maxLength={4000}
                  className="note-textarea"
                  value={noteContent}
                  onChange={(event) => setNoteContent(event.target.value)}
                  placeholder={
                    noteIsQuote
                      ? t('notes.contentPlaceholderQuote')
                      : t('notes.contentPlaceholderNote')
                  }
                  required
                />

                <div className="panel-actions">
                  {editingNoteId !== null && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={resetNoteForm}
                    >
                      {t('common.cancel')}
                    </button>
                  )}
                  <button
                    type="submit"
                    className="primary-button panel-submit"
                    disabled={saving || !noteContent.trim()}
                  >
                    {editingNoteId !== null
                      ? t('notes.updateSubmit')
                      : noteIsQuote
                        ? t('notes.addQuoteSubmit')
                        : t('notes.addSubmit')}
                  </button>
                </div>
              </form>

              {(detail.notes ?? []).length === 0 ? (
                <p className="empty-reviews">{t('notes.empty')}</p>
              ) : (
                <div className="notes-list">
                  {(detail.notes ?? []).map((note) => (
                    <article
                      className={`note-card ${note.is_quote ? 'note-card-quote' : ''}`}
                      key={note.id}
                    >
                      <div className="note-card-top">
                        <div className="note-card-badges">
                          <span className="mine-badge">
                            {note.is_quote ? t('notes.typeQuote') : t('notes.typeNote')}
                          </span>
                          {note.page_number !== null && (
                            <span className="note-page-badge">
                              {t('notes.pageBadge', { page: note.page_number })}
                            </span>
                          )}
                          <span className="review-date">
                            {formatDateTime(note.created_at, locale)}
                          </span>
                        </div>
                        <div className="note-card-actions">
                          <button
                            type="button"
                            className="card-link-button"
                            disabled={saving}
                            onClick={() => startEditNote(note)}
                          >
                            {t('notes.edit')}
                          </button>
                          <button
                            type="button"
                            className="danger-link-button"
                            disabled={saving}
                            onClick={() => handleDeleteNote(note.id)}
                          >
                            {t('detail.deleteReview')}
                          </button>
                        </div>
                      </div>
                      {note.is_quote ? (
                        <blockquote className="note-quote-text">“{note.content}”</blockquote>
                      ) : (
                        <p className="review-content">{note.content}</p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="detail-reviews">
              <div className="detail-reviews-header">
                <div>
                  <h3>{t('detail.reviewsHeading')}</h3>
                  <span>
                    {detail.reviews.length === 1
                      ? t('detail.oneCatalogReview')
                      : t('detail.manyCatalogReviews', { count: detail.reviews.length })}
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
                      {t('detail.editMyReview')}
                    </button>
                    <button
                      type="button"
                      className="text-button danger-outline-button"
                      disabled={saving}
                      onClick={handleDeleteReview}
                    >
                      {t('detail.deleteReview')}
                    </button>
                  </div>
                )}
              </div>

              {(!myReview || editingReview) && (
                <form className="review-form" onSubmit={handleSaveReview}>
                  <div className="rating-row">
                    <span>{t('detail.ratingLabel')}</span>
                    <div className="star-picker" role="group" aria-label={t('detail.starGroupAria')}>
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={`star-button ${ratingInput !== null && value <= ratingInput ? 'active' : ''}`}
                          aria-label={
                            value === 1
                              ? t('detail.starOneAria')
                              : t('detail.starManyAria', { count: value })
                          }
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
                          {t('common.remove')}
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="detail-field">
                    <span>{t('detail.commentLabel')}</span>
                    <textarea
                      rows={3}
                      maxLength={5000}
                      value={contentInput}
                      onChange={(event) => setContentInput(event.target.value)}
                      placeholder={t('detail.commentPlaceholder')}
                    />
                  </label>

                  <div className="review-form-footer">
                    <label className="checkbox-field">
                      <input
                        type="checkbox"
                        checked={spoilersInput}
                        onChange={(event) => setSpoilersInput(event.target.checked)}
                      />
                      <span>{t('detail.containsSpoilers')}</span>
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
                          {t('common.cancel')}
                        </button>
                      )}
                      <button
                        type="submit"
                        className="primary-button panel-submit"
                        disabled={saving}
                      >
                        {myReview ? t('detail.saveChanges') : t('detail.publishReview')}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {detail.reviews.length === 0 ? (
                <p className="empty-reviews">{t('detail.emptyReviews')}</p>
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
                            {isMine && <span className="mine-badge">{t('common.you')}</span>}
                            <span className="review-date">
                              {formatDateTime(review.created_at, locale)}
                            </span>
                          </div>
                          {review.rating !== null && (
                            <span
                              className="review-stars"
                              aria-label={t('preview.starsAria', { rating: review.rating })}
                            >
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
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

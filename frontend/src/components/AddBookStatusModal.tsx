import { useEffect, useState } from 'react'
import { orderedStatuses, statusLabels } from '../types/api'
import type { OpenLibraryBook, ReadingStatus } from '../types/api'
import { BookCover } from './BookCover'

interface AddBookStatusModalProps {
  book: OpenLibraryBook
  busy: boolean
  onClose: () => void
  onSelectStatus: (
    book: OpenLibraryBook,
    status: ReadingStatus,
    totalPages?: number | null,
  ) => void
}

const statusDescriptions: Record<ReadingStatus, string> = {
  want_to_read: 'Guardar para leer más adelante',
  reading: 'Empiezas hoy (registra fecha de inicio)',
  finished: 'Ya lo leíste (se marca al 100% con fecha de hoy)',
  on_hold: 'Lo empezaste pero está en pausa',
  dropped: 'Decidiste no continuarlo',
}

export function AddBookStatusModal({
  book,
  busy,
  onClose,
  onSelectStatus,
}: AddBookStatusModalProps) {
  const [totalPagesInput, setTotalPagesInput] = useState('')

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  function handleChoose(status: ReadingStatus) {
    const parsed = Number.parseInt(totalPagesInput.trim(), 10)
    const totalPages =
      !Number.isNaN(parsed) && parsed >= 1 && parsed <= 100_000 ? parsed : null
    onSelectStatus(book, status, totalPages)
  }

  return (
    <div
      className="modal-backdrop-layer"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="detail-modal add-status-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-status-title"
      >
        <div className="detail-modal-header">
          <span className="section-kicker">AÑADIR A TU BIBLIOTECA</span>
          <button
            type="button"
            className="modal-close-button"
            onClick={onClose}
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>

        <div className="detail-modal-body">
          <div className="add-status-book">
            <BookCover book={book} />
            <div className="add-status-book-info">
              <h2 id="add-status-title">{book.title}</h2>
              <p>{book.author_names.join(', ') || 'Autor desconocido'}</p>
            </div>
          </div>

          {book.total_pages === null && (
            <label className="detail-field">
              <span>Total de páginas de tu edición (opcional)</span>
              <input
                type="number"
                min={1}
                max={100_000}
                value={totalPagesInput}
                onChange={(event) => setTotalPagesInput(event.target.value)}
                placeholder="Ej. 200 (si el catálogo no lo tiene)"
              />
            </label>
          )}

          <p className="add-status-prompt">¿En qué estado quieres añadir este libro?</p>

          <div className="status-choice-list">
            {orderedStatuses.map((status) => (
              <button
                key={status}
                type="button"
                className="status-choice-button"
                disabled={busy}
                onClick={() => handleChoose(status)}
              >
                <span className="status-choice-top">
                  <i className={`dot dot-${status}`} />
                  <strong>{statusLabels[status]}</strong>
                </span>
                <span className="status-choice-hint">{statusDescriptions[status]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

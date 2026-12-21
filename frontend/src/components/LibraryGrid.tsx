import { useState } from 'react'
import { orderedStatuses, statusLabels } from '../types/api'
import type {
  LibraryEntry,
  LibrarySort,
  ReadingStatus,
  StatusFilter,
} from '../types/api'
import { BookCover } from './BookCover'

interface LibraryGridProps {
  library: LibraryEntry[]
  filteredLibrary: LibraryEntry[]
  statusFilter: StatusFilter
  libraryQuery: string
  sortBy: LibrarySort
  counts: Record<ReadingStatus, number>
  onStatusFilterChange: (filter: StatusFilter) => void
  onLibraryQueryChange: (value: string) => void
  onSortByChange: (sort: LibrarySort) => void
  onUpdateStatus: (entry: LibraryEntry, status: ReadingStatus) => void
  onSelectEntry: (entry: LibraryEntry) => void
  onRemoveEntry: (entry: LibraryEntry) => Promise<void>
}

export function LibraryGrid({
  library,
  filteredLibrary,
  statusFilter,
  libraryQuery,
  sortBy,
  counts,
  onStatusFilterChange,
  onLibraryQueryChange,
  onSortByChange,
  onUpdateStatus,
  onSelectEntry,
  onRemoveEntry,
}: LibraryGridProps) {
  const [confirmingId, setConfirmingId] = useState<number | null>(null)
  const [removingId, setRemovingId] = useState<number | null>(null)

  async function handleConfirmRemove(entry: LibraryEntry) {
    setRemovingId(entry.id)
    try {
      await onRemoveEntry(entry)
      setConfirmingId(null)
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <>
      <div className="subsection-title collection-title">
        <h3>Mis lecturas</h3>
        <span>
          {library.length
            ? `${filteredLibrary.length} de ${library.length} libros`
            : 'Tu colección empieza con una historia'}
        </span>
      </div>

      {library.length > 0 && (
        <div className="library-toolbar">
          <div className="filter-pills" role="tablist" aria-label="Filtrar por estado">
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'all'}
              className={`filter-pill ${statusFilter === 'all' ? 'active' : ''}`}
              onClick={() => onStatusFilterChange('all')}
            >
              Todos <span>{library.length}</span>
            </button>
            {orderedStatuses.map((status) => (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={statusFilter === status}
                className={`filter-pill ${statusFilter === status ? 'active' : ''}`}
                onClick={() => onStatusFilterChange(status)}
              >
                <i className={`dot dot-${status}`} />
                {statusLabels[status]} <span>{counts[status]}</span>
              </button>
            ))}
          </div>

          <div className="library-controls-right">
            <input
              type="search"
              className="library-filter-input"
              value={libraryQuery}
              onChange={(event) => onLibraryQueryChange(event.target.value)}
              placeholder="Filtrar en tu biblioteca..."
              aria-label="Filtrar libros en tu biblioteca"
            />
            <select
              className="library-sort-select"
              value={sortBy}
              onChange={(event) => onSortByChange(event.target.value as LibrarySort)}
              aria-label="Ordenar biblioteca"
            >
              <option value="recent">Recién agregados</option>
              <option value="title">Título (A–Z)</option>
              <option value="author">Autor (A–Z)</option>
              <option value="progress">Mayor progreso</option>
              <option value="rating">Mejor calificados</option>
              <option value="year">Año de publicación</option>
            </select>
          </div>
        </div>
      )}

      {library.length === 0 ? (
        <div className="empty-library">
          <div className="empty-icon">✳</div>
          <h3>Aún no hay libros en tus estantes</h3>
          <p>Busca un título arriba y empieza a construir tu biblioteca personal.</p>
        </div>
      ) : filteredLibrary.length === 0 ? (
        <div className="empty-library">
          <h3>No hay libros que coincidan con este filtro</h3>
          <p>Prueba cambiando el estado seleccionado o borrando el texto del filtro.</p>
          <button
            type="button"
            className="text-button empty-reset-button"
            onClick={() => {
              onStatusFilterChange('all')
              onLibraryQueryChange('')
            }}
          >
            Mostrar toda mi biblioteca
          </button>
        </div>
      ) : (
        <div className="row g-3">
          {filteredLibrary.map((entry) => {
            const totalPages = entry.book.total_pages
            const isFinished = entry.status === 'finished'
            const displayPage =
              isFinished && totalPages ? totalPages : entry.current_page
            const percent = isFinished
              ? 100
              : totalPages && totalPages > 0
                ? Math.min(100, Math.round((entry.current_page / totalPages) * 100))
                : null

            return (
              <article className="col-12 col-md-6 col-xl-4" key={entry.id}>
                <div className="book-card h-100">
                  <button
                    type="button"
                    className="cover-trigger"
                    onClick={() => onSelectEntry(entry)}
                    aria-label={`Ver detalles de ${entry.book.title}`}
                  >
                    <BookCover book={entry.book} />
                  </button>
                  <div className="book-info">
                    <div className="card-top-row">
                      <span className={`status-pill status-${entry.status}`}>
                        {statusLabels[entry.status]}
                      </span>
                      <div className="card-badges-right">
                        {entry.user_rating !== null ? (
                          <span className="card-rating" title="Tu calificación">
                            ★ {entry.user_rating}
                          </span>
                        ) : entry.book.average_rating !== null ? (
                          <span className="card-rating card-rating-avg" title="Calificación promedio">
                            ★ {entry.book.average_rating.toFixed(1)}
                          </span>
                        ) : null}
                        {entry.re_read_count > 0 && (
                          <span className="reread-badge" title="Relecturas">
                            ↻ {entry.re_read_count}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="title-trigger"
                      onClick={() => onSelectEntry(entry)}
                    >
                      <h4>{entry.book.title}</h4>
                    </button>
                    <p>{entry.book.author_names.join(', ') || 'Autor desconocido'}</p>

                    {(isFinished || totalPages || entry.current_page > 0) && (
                      <div className="progress-block">
                        <div className="progress-meta">
                          <span>
                            {totalPages
                              ? `${displayPage} / ${totalPages} págs.`
                              : isFinished
                                ? 'Completado'
                                : `Página ${entry.current_page}`}
                          </span>
                          {percent !== null && <span>{percent}%</span>}
                        </div>
                        {percent !== null && (
                          <div className="progress-track" aria-hidden="true">
                            <div
                              className="progress-fill"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {totalPages === null && (
                      <button
                        type="button"
                        className="missing-pages-hint"
                        onClick={() => onSelectEntry(entry)}
                      >
                        Sin total de páginas · añadir
                      </button>
                    )}

                    {(entry.start_date || entry.finish_date) && (
                      <div className="card-dates">
                        {entry.start_date && <span>Inicio: {entry.start_date}</span>}
                        {entry.finish_date && <span>Fin: {entry.finish_date}</span>}
                      </div>
                    )}

                    <label className="status-control">
                      <span className="sr-only">Estado de lectura</span>
                      <select
                        value={entry.status}
                        onChange={(event) =>
                          onUpdateStatus(entry, event.target.value as ReadingStatus)
                        }
                      >
                        {orderedStatuses.map((status) => (
                          <option value={status} key={status}>
                            {statusLabels[status]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="card-actions">
                      <button
                        type="button"
                        className="card-link-button"
                        onClick={() => onSelectEntry(entry)}
                      >
                        Detalles y reseñas
                      </button>

                      {confirmingId === entry.id ? (
                        <span className="confirm-remove">
                          <span>¿Quitar?</span>
                          <button
                            type="button"
                            className="danger-link-button"
                            disabled={removingId === entry.id}
                            onClick={() => handleConfirmRemove(entry)}
                          >
                            {removingId === entry.id ? '...' : 'Sí'}
                          </button>
                          <button
                            type="button"
                            className="muted-link-button"
                            onClick={() => setConfirmingId(null)}
                          >
                            No
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="muted-link-button"
                          onClick={() => setConfirmingId(entry.id)}
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}

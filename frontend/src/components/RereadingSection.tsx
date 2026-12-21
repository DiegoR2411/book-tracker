import type { LibraryEntry } from '../types/api'
import { BookCover } from './BookCover'

interface RereadingSectionProps {
  entries: LibraryEntry[]
  hasFinishedBooks: boolean
  busy: boolean
  onSelectEntry: (entry: LibraryEntry) => void
  onStartReread: (entry: LibraryEntry) => Promise<void>
}

export function RereadingSection({
  entries,
  hasFinishedBooks,
  busy,
  onSelectEntry,
  onStartReread,
}: RereadingSectionProps) {
  if (entries.length === 0 && !hasFinishedBooks) return null

  const activeRereads = entries.filter((entry) => entry.status === 'reading')
  const pastRereads = entries.filter((entry) => entry.status !== 'reading')
  const ordered = [...activeRereads, ...pastRereads]

  return (
    <section className="reread-section" aria-labelledby="reread-section-heading">
      <div className="subsection-title">
        <div>
          <span className="section-kicker">RELECTURAS</span>
          <h3 id="reread-section-heading" className="reread-heading">
            Releyendo y relecturas
          </h3>
        </div>
        <span>
          {activeRereads.length > 0
            ? `${activeRereads.length} releyendo ahora · ${entries.length} en total`
            : `${entries.length} libros releídos`}
        </span>
      </div>

      {ordered.length === 0 ? (
        <div className="reread-empty-hint">
          <span>
            ¿Quieres volver a una historia que ya terminaste? Pulsa{' '}
            <strong>↻ Volver a leer</strong> en cualquier libro terminado para empezar
            una relectura sin perder tu historial.
          </span>
        </div>
      ) : (
        <div className="row g-3">
          {ordered.map((entry) => {
            const isActivelyRereading = entry.status === 'reading'
            const totalPages = entry.book.total_pages
            const percent =
              entry.status === 'finished'
                ? 100
                : totalPages && totalPages > 0
                  ? Math.min(100, Math.round((entry.current_page / totalPages) * 100))
                  : null

            return (
              <article className="col-12 col-md-6 col-xl-4" key={entry.id}>
                <div className="book-card reread-card h-100">
                  <button
                    type="button"
                    className="cover-trigger"
                    onClick={() => onSelectEntry(entry)}
                    aria-label={`Ver detalles de ${entry.book.title}`}
                  >
                    <BookCover book={entry.book} />
                  </button>
                  <div className="book-info">
                    <span
                      className={`status-pill ${isActivelyRereading ? 'status-rereading' : 'status-finished'}`}
                    >
                      {isActivelyRereading
                        ? `↻ Releyendo · Vuelta #${entry.re_read_count + 1}`
                        : `↻ Releído ${entry.re_read_count} ${entry.re_read_count === 1 ? 'vez' : 'veces'}`}
                    </span>
                    <button
                      type="button"
                      className="title-trigger"
                      onClick={() => onSelectEntry(entry)}
                    >
                      <h4>{entry.book.title}</h4>
                    </button>
                    <p>{entry.book.author_names.join(', ') || 'Autor desconocido'}</p>

                    {percent !== null && (
                      <div className="progress-block">
                        <div className="progress-meta">
                          <span>
                            {totalPages
                              ? `${entry.status === 'finished' ? totalPages : entry.current_page} / ${totalPages} págs.`
                              : 'Completado'}
                          </span>
                          <span>{percent}%</span>
                        </div>
                        <div className="progress-track" aria-hidden="true">
                          <div className="progress-fill" style={{ width: `${percent}%` }} />
                        </div>
                      </div>
                    )}

                    <div className="card-actions">
                      <button
                        type="button"
                        className="card-link-button"
                        onClick={() => onSelectEntry(entry)}
                      >
                        Detalles y reseñas
                      </button>
                      {entry.status === 'finished' && (
                        <button
                          type="button"
                          className="card-link-button"
                          disabled={busy}
                          onClick={() => onStartReread(entry)}
                        >
                          ↻ Volver a leer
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
    </section>
  )
}

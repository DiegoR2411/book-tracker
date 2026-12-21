import { statusLabels } from '../types/api'
import type { LibraryEntry, ReadingStatus } from '../types/api'
import { BookCover } from './BookCover'

interface LibraryGridProps {
  library: LibraryEntry[]
  onUpdateStatus: (entry: LibraryEntry, status: ReadingStatus) => void
}

export function LibraryGrid({ library, onUpdateStatus }: LibraryGridProps) {
  return (
    <>
      <div className="subsection-title collection-title">
        <h3>Mis lecturas</h3>
        <span>
          {library.length
            ? 'Tu colección personal'
            : 'Tu colección empieza con una historia'}
        </span>
      </div>
      {library.length === 0 ? (
        <div className="empty-library">
          <div className="empty-icon">✳</div>
          <h3>Aún no hay libros en tus estantes</h3>
          <p>Busca un título arriba y empieza a construir tu biblioteca personal.</p>
        </div>
      ) : (
        <div className="row g-3">
          {library.map((entry) => (
            <article className="col-12 col-md-6 col-xl-4" key={entry.id}>
              <div className="book-card h-100">
                <BookCover book={entry.book} />
                <div className="book-info">
                  <span className={`status-pill status-${entry.status}`}>
                    {statusLabels[entry.status]}
                  </span>
                  <h4>{entry.book.title}</h4>
                  <p>{entry.book.author_names.join(', ') || 'Autor desconocido'}</p>
                  {entry.book.total_pages && (
                    <span className="page-count">
                      {entry.current_page} / {entry.book.total_pages} páginas
                    </span>
                  )}
                  <label className="status-control">
                    <span className="sr-only">Estado de lectura</span>
                    <select
                      value={entry.status}
                      onChange={(event) =>
                        onUpdateStatus(entry, event.target.value as ReadingStatus)
                      }
                    >
                      {Object.entries(statusLabels).map(([value, label]) => (
                        <option value={value} key={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  )
}

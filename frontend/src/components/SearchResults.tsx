import type { OpenLibraryBook } from '../types/api'
import { BookCover } from './BookCover'

interface SearchResultsProps {
  results: OpenLibraryBook[]
  existingOpenLibraryIds: Set<string>
  busy: boolean
  onPreviewBook: (book: OpenLibraryBook) => void
  onAddBook: (book: OpenLibraryBook) => void
}

export function SearchResults({
  results,
  existingOpenLibraryIds,
  busy,
  onPreviewBook,
  onAddBook,
}: SearchResultsProps) {
  if (results.length === 0) return null

  return (
    <div className="results-block">
      <div className="subsection-title">
        <h3>Resultados de búsqueda</h3>
        <span>{results.length} libros · haz clic para leer la sinopsis</span>
      </div>
      <div className="row g-3">
        {results.map((book) => {
          const alreadyInLibrary = existingOpenLibraryIds.has(book.open_library_id)
          const metaParts = [
            book.publication_year ? String(book.publication_year) : 'EDICIÓN ABIERTA',
            book.total_pages ? `${book.total_pages} págs.` : null,
          ].filter(Boolean)

          return (
            <article className="col-12 col-md-6 col-xl-4" key={book.open_library_id}>
              <div className="book-card h-100">
                <button
                  type="button"
                  className="cover-trigger"
                  onClick={() => onPreviewBook(book)}
                  aria-label={`Ver sinopsis de ${book.title}`}
                >
                  <BookCover book={book} />
                </button>
                <div className="book-info">
                  <span className="book-year">{metaParts.join(' · ')}</span>
                  <button
                    type="button"
                    className="title-trigger"
                    onClick={() => onPreviewBook(book)}
                  >
                    <h4>{book.title}</h4>
                  </button>
                  <p>{book.author_names.join(', ') || 'Autor desconocido'}</p>
                  <div className="card-actions search-card-actions">
                    <button
                      type="button"
                      className="card-link-button"
                      onClick={() => onPreviewBook(book)}
                    >
                      Ver sinopsis
                    </button>
                    <button
                      type="button"
                      className={`add-button search-add-button ${alreadyInLibrary ? 'add-button-added' : ''}`}
                      onClick={() => onAddBook(book)}
                      disabled={busy || alreadyInLibrary}
                    >
                      {alreadyInLibrary ? '✓ En tu biblioteca' : '+ Añadir'}
                    </button>
                  </div>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}

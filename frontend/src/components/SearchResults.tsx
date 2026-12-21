import type { OpenLibraryBook } from '../types/api'
import { BookCover } from './BookCover'

interface SearchResultsProps {
  results: OpenLibraryBook[]
  busy: boolean
  onAddBook: (book: OpenLibraryBook) => void
}

export function SearchResults({ results, busy, onAddBook }: SearchResultsProps) {
  if (results.length === 0) return null

  return (
    <div className="results-block">
      <div className="subsection-title">
        <h3>Resultados de búsqueda</h3>
        <span>{results.length} libros</span>
      </div>
      <div className="row g-3">
        {results.map((book) => (
          <article className="col-12 col-md-6 col-xl-4" key={book.open_library_id}>
            <div className="book-card h-100">
              <BookCover book={book} />
              <div className="book-info">
                <span className="book-year">
                  {book.publication_year ?? 'EDICIÓN ABIERTA'}
                </span>
                <h4>{book.title}</h4>
                <p>{book.author_names.join(', ') || 'Autor desconocido'}</p>
                <button
                  className="add-button"
                  onClick={() => onAddBook(book)}
                  disabled={busy}
                >
                  + Añadir a mi biblioteca
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

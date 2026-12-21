import type { OpenLibraryBook, RecommendationItem } from '../types/api'
import { BookCover } from './BookCover'

interface RecommendationsSectionProps {
  items: RecommendationItem[]
  basedOn: string[]
  loading: boolean
  error: string
  existingOpenLibraryIds: Set<string>
  busy: boolean
  onRefresh: () => void
  onPreviewBook: (book: OpenLibraryBook) => void
  onAddBook: (book: OpenLibraryBook) => void
}

export function RecommendationsSection({
  items,
  basedOn,
  loading,
  error,
  existingOpenLibraryIds,
  busy,
  onRefresh,
  onPreviewBook,
  onAddBook,
}: RecommendationsSectionProps) {
  return (
    <section className="recommendations-section" aria-labelledby="recommendations-heading">
      <div className="recommendations-header">
        <div>
          <span className="section-kicker">DESCUBRE TU PRÓXIMA LECTURA</span>
          <h3 id="recommendations-heading">Recomendados para ti</h3>
          {basedOn.length > 0 && (
            <p className="recommendations-basis">
              Basado en: {basedOn.join(' · ')}
            </p>
          )}
        </div>
        <button
          type="button"
          className="text-button"
          disabled={loading}
          onClick={onRefresh}
        >
          {loading ? 'Buscando...' : '↻ Actualizar'}
        </button>
      </div>

      {error ? (
        <div className="recommendations-empty">
          <p>{error}</p>
          <button type="button" className="text-button" onClick={onRefresh}>
            Reintentar
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <div className="recommendations-empty">
          <p>Buscando recomendaciones según tus lecturas y gustos...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="recommendations-empty">
          <p>
            Califica libros o agrega tu género favorito en tu perfil para afinar tus
            recomendaciones.
          </p>
        </div>
      ) : (
        <div className="row g-3">
          {items.map((item) => {
            const { book } = item
            const alreadyInLibrary = existingOpenLibraryIds.has(book.open_library_id)
            const metaParts = [
              book.publication_year ? String(book.publication_year) : null,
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
                    <span className="recommendation-reason">{item.reason}</span>
                    <button
                      type="button"
                      className="title-trigger"
                      onClick={() => onPreviewBook(book)}
                    >
                      <h4>{book.title}</h4>
                    </button>
                    <p>{book.author_names.join(', ') || 'Autor desconocido'}</p>
                    {metaParts.length > 0 && (
                      <span className="book-year">{metaParts.join(' · ')}</span>
                    )}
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
      )}
    </section>
  )
}

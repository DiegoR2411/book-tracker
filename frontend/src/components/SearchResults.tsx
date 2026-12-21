import { useI18n } from '../i18n/useI18n'
import type { OpenLibraryBook } from '../types/api'
import { BookCover } from './BookCover'

interface SearchResultsProps {
  results: OpenLibraryBook[]
  existingOpenLibraryIds: Set<string>
  busy: boolean
  onPreviewBook: (book: OpenLibraryBook) => void
  onAddBook: (book: OpenLibraryBook) => void
  onClear?: () => void
}

export function SearchResults({
  results,
  existingOpenLibraryIds,
  busy,
  onPreviewBook,
  onAddBook,
  onClear,
}: SearchResultsProps) {
  const { t } = useI18n()

  if (results.length === 0) return null

  return (
    <div className="results-block">
      <div className="subsection-title">
        <div>
          <h3>{t('search.resultsTitle')}</h3>
          <span className="subsection-subtitle">
            {t('search.resultsHint', { count: results.length })}
          </span>
        </div>
        {onClear && (
          <button type="button" className="text-button" onClick={onClear}>
            {t('search.clearResults')}
          </button>
        )}
      </div>
      <div className="row g-3">
        {results.map((book) => {
          const alreadyInLibrary = existingOpenLibraryIds.has(book.open_library_id)
          const metaParts = [
            book.publication_year ? String(book.publication_year) : t('common.openEdition'),
            book.total_pages ? t('common.pagesShort', { count: book.total_pages }) : null,
          ].filter(Boolean)

          return (
            <article className="col-12 col-md-6 col-xl-4" key={book.open_library_id}>
              <div className="book-card h-100">
                <button
                  type="button"
                  className="cover-trigger"
                  onClick={() => onPreviewBook(book)}
                  aria-label={t('library.viewSynopsisAria', { title: book.title })}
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
                  <p>{book.author_names.join(', ') || t('common.unknownAuthor')}</p>
                  <div className="card-actions search-card-actions">
                    <button
                      type="button"
                      className="card-link-button"
                      onClick={() => onPreviewBook(book)}
                    >
                      {t('common.viewSynopsis')}
                    </button>
                    <button
                      type="button"
                      className={`add-button search-add-button ${alreadyInLibrary ? 'add-button-added' : ''}`}
                      onClick={() => onAddBook(book)}
                      disabled={busy || alreadyInLibrary}
                    >
                      {alreadyInLibrary ? t('common.inLibrary') : t('common.addShort')}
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

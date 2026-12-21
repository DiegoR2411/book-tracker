import { useI18n } from '../i18n/useI18n'
import type { OpenLibraryBook, RecommendationItem } from '../types/api'
import { BookCover } from './BookCover'

interface RecommendationsSectionProps {
  items: RecommendationItem[]
  basedOn: string[]
  loading: boolean
  error: string
  existingOpenLibraryIds: Set<string>
  busy: boolean
  flush?: boolean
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
  flush = false,
  onRefresh,
  onPreviewBook,
  onAddBook,
}: RecommendationsSectionProps) {
  const { language, t } = useI18n()

  function formatReason(item: RecommendationItem): string {
    if (language === 'es') return item.reason
    const primaryAuthor = item.book.author_names[0]
    if (item.source === 'popular') return t('recs.reasonPopular')
    if (item.source === 'rated_author' && primaryAuthor) {
      return t('recs.reasonRatedAuthor', { author: primaryAuthor })
    }
    if (item.source === 'library_author' && primaryAuthor) {
      return t('recs.reasonLibraryAuthor', { author: primaryAuthor })
    }
    if (item.source === 'favorite_genre') {
      return item.reason.replace(/^Para ti\s*·\s*/i, 'For you · ')
    }
    return item.reason
  }

  return (
    <section
      className={`recommendations-section ${flush ? 'section-panel-flush' : ''}`}
      aria-labelledby="recommendations-heading"
    >
      <div className="recommendations-header">
        <div>
          <span className="section-kicker">{t('recs.kicker')}</span>
          <h3 id="recommendations-heading">{t('recs.heading')}</h3>
          {basedOn.length > 0 && (
            <p className="recommendations-basis">
              {t('recs.basedOn', {
                items: basedOn
                  .map((label) =>
                    language === 'en' && label === 'Para ti' ? 'For you' : label,
                  )
                  .join(' · '),
              })}
            </p>
          )}
        </div>
        <button
          type="button"
          className="text-button"
          disabled={loading}
          onClick={onRefresh}
        >
          {loading ? t('library.searching') : t('recs.refresh')}
        </button>
      </div>

      {error ? (
        <div className="recommendations-empty">
          <p>{error}</p>
          <button type="button" className="text-button" onClick={onRefresh}>
            {t('common.retry')}
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <div className="recommendations-empty">
          <p>{t('recs.loading')}</p>
        </div>
      ) : items.length === 0 ? (
        <div className="recommendations-empty">
          <p>{t('recs.empty')}</p>
        </div>
      ) : (
        <div className="row g-3">
          {items.map((item) => {
            const { book } = item
            const alreadyInLibrary = existingOpenLibraryIds.has(book.open_library_id)
            const metaParts = [
              book.publication_year ? String(book.publication_year) : null,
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
                    <span className="recommendation-reason">{formatReason(item)}</span>
                    <button
                      type="button"
                      className="title-trigger"
                      onClick={() => onPreviewBook(book)}
                    >
                      <h4>{book.title}</h4>
                    </button>
                    <p>{book.author_names.join(', ') || t('common.unknownAuthor')}</p>
                    {metaParts.length > 0 && (
                      <span className="book-year">{metaParts.join(' · ')}</span>
                    )}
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
      )}
    </section>
  )
}

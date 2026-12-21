import { useState } from 'react'
import type { FormEvent } from 'react'
import { browseCommunity } from '../api/community'
import { useI18n } from '../i18n/useI18n'
import type {
  CommunityBookItem,
  CommunityBrowseResponse,
  CommunityBrowseSection,
  CommunityOverview,
  CommunityReaderItem,
  CommunityReadingItem,
  CommunityReviewItem,
  OpenLibraryBook,
} from '../types/api'
import { BookCover } from './BookCover'

const BROWSE_PAGE_SIZE = 18

interface CommunitySectionProps {
  token?: string
  overview: CommunityOverview | null
  loading: boolean
  error: string
  currentUsername: string | null
  entryIdByOpenLibraryId: Map<string, number>
  busy: boolean
  onRefresh: () => void
  onPreviewBook: (book: OpenLibraryBook) => void
  onAddBook: (book: OpenLibraryBook) => void
  onOpenLibraryEntry: (entryId: number) => void
  onViewUserProfile: (username: string) => void
  onGoToLibrary?: () => void
}

function bookItemToOpenLibraryBook(item: CommunityBookItem): OpenLibraryBook | null {
  if (!item.open_library_id) return null
  return {
    open_library_id: item.open_library_id,
    title: item.title,
    author_names: item.author_names,
    publication_year: item.publication_year,
    cover_url: item.cover_url,
    isbn: null,
    language: null,
    total_pages: item.total_pages,
  }
}

function reviewItemToOpenLibraryBook(item: CommunityReviewItem): OpenLibraryBook | null {
  if (!item.open_library_id) return null
  return {
    open_library_id: item.open_library_id,
    title: item.book_title,
    author_names: item.book_authors,
    publication_year: item.book_publication_year,
    cover_url: item.book_cover_url,
    isbn: null,
    language: null,
    total_pages: item.book_total_pages,
  }
}

function readingItemToOpenLibraryBook(item: CommunityReadingItem): OpenLibraryBook | null {
  if (!item.open_library_id) return null
  return {
    open_library_id: item.open_library_id,
    title: item.book_title,
    author_names: item.book_authors,
    publication_year: item.book_publication_year,
    cover_url: item.book_cover_url,
    isbn: null,
    language: null,
    total_pages: item.total_pages,
  }
}

export function CommunitySection({
  token = '',
  overview,
  loading,
  error,
  currentUsername,
  entryIdByOpenLibraryId,
  busy,
  onRefresh,
  onPreviewBook,
  onAddBook,
  onOpenLibraryEntry,
  onViewUserProfile,
  onGoToLibrary,
}: CommunitySectionProps) {
  const { locale, t } = useI18n()
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<number, boolean>>({})
  const [readerLookup, setReaderLookup] = useState('')
  const [activeSection, setActiveSection] = useState<CommunityBrowseSection | null>(null)
  const [browseQuery, setBrowseQuery] = useState('')
  const [browseData, setBrowseData] = useState<CommunityBrowseResponse | null>(null)
  const [browseLoading, setBrowseLoading] = useState(false)
  const [browseError, setBrowseError] = useState('')

  async function loadBrowseSection(
    section: CommunityBrowseSection,
    options: { query?: string; offset?: number; append?: boolean } = {},
  ) {
    if (!token) return
    setBrowseLoading(true)
    setBrowseError('')
    try {
      const response = await browseCommunity(token, section, {
        q: options.query,
        limit: BROWSE_PAGE_SIZE,
        offset: options.offset ?? 0,
      })
      setBrowseData((current) => {
        if (!options.append || !current || current.section !== section) {
          return response
        }
        return {
          ...response,
          books: [...current.books, ...response.books],
          readers: [...current.readers, ...response.readers],
          reviews: [...current.reviews, ...response.reviews],
          reading_now: [...current.reading_now, ...response.reading_now],
        }
      })
    } catch (cause) {
      setBrowseError(
        cause instanceof Error ? cause.message : t('community.loadError'),
      )
    } finally {
      setBrowseLoading(false)
    }
  }

  function handleSelectStatCard(section: CommunityBrowseSection) {
    if (activeSection === section) {
      setActiveSection(null)
      setBrowseData(null)
      setBrowseQuery('')
      setBrowseError('')
      return
    }
    setActiveSection(section)
    setBrowseQuery('')
    setBrowseData(null)
    void loadBrowseSection(section, { query: '', offset: 0, append: false })
  }

  function handleBrowseSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!activeSection) return
    void loadBrowseSection(activeSection, {
      query: browseQuery,
      offset: 0,
      append: false,
    })
  }

  function getBrowseTitle(section: CommunityBrowseSection): string {
    switch (section) {
      case 'books':
        return t('community.browseBooksTitle')
      case 'readers':
        return t('community.browseReadersTitle')
      case 'reviews':
        return t('community.browseReviewsTitle')
      case 'reading':
        return t('community.browseReadingTitle')
    }
  }

  function getLoadedCount(data: CommunityBrowseResponse | null): number {
    if (!data) return 0
    switch (data.section) {
      case 'books':
        return data.books.length
      case 'readers':
        return data.readers.length
      case 'reviews':
        return data.reviews.length
      case 'reading':
        return data.reading_now.length
    }
  }

  function handleOpenCommunityBook(book: OpenLibraryBook | null) {
    if (!book) return
    const existingId = entryIdByOpenLibraryId.get(book.open_library_id)
    if (existingId !== undefined) {
      onOpenLibraryEntry(existingId)
      return
    }
    onPreviewBook(book)
  }

  function handleReaderLookupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleaned = readerLookup.trim().replace(/^@+/, '')
    if (!cleaned) return
    onViewUserProfile(cleaned)
    setReaderLookup('')
  }

  function renderBookCard(item: CommunityBookItem, rank?: number, keyPrefix = 'book') {
    const previewable = bookItemToOpenLibraryBook(item)
    const existingId = item.open_library_id
      ? entryIdByOpenLibraryId.get(item.open_library_id)
      : undefined
    const readersLabel =
      item.readers_count === 1
        ? t('community.readersCountOne')
        : t('community.readersCountMany', { count: item.readers_count })
    const reviewsLabel =
      item.review_count === 1
        ? t('community.reviewsCountOne')
        : t('community.reviewsCountMany', { count: item.review_count })

    return (
      <article
        className="col-12 col-md-6 col-xl-4"
        key={`${keyPrefix}-${rank ?? 'pop'}-${item.book_id}`}
      >
        <div className="book-card h-100">
          <button
            type="button"
            className="cover-trigger"
            disabled={!previewable}
            onClick={() => handleOpenCommunityBook(previewable)}
            aria-label={t('library.viewSynopsisAria', { title: item.title })}
          >
            <BookCover book={{ title: item.title, cover_url: item.cover_url }} />
          </button>
          <div className="book-info">
            <div className="card-top-row">
              <div className="community-book-badges">
                {rank !== undefined && <span className="rank-badge">#{rank}</span>}
                {item.average_rating !== null && (
                  <span className="rating-pill">★ {item.average_rating.toFixed(1)}</span>
                )}
              </div>
              <span className="book-year">{readersLabel}</span>
            </div>

            <button
              type="button"
              className="title-trigger"
              disabled={!previewable}
              onClick={() => handleOpenCommunityBook(previewable)}
            >
              <h4>{item.title}</h4>
            </button>
            <p>{item.author_names.join(', ') || t('common.unknownAuthor')}</p>

            <span className="book-year">
              {[
                item.review_count > 0 ? reviewsLabel : null,
                item.publication_year ? String(item.publication_year) : null,
                item.total_pages ? t('common.pagesShort', { count: item.total_pages }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>

            {previewable && (
              <div className="card-actions search-card-actions">
                <button
                  type="button"
                  className="card-link-button"
                  onClick={() => handleOpenCommunityBook(previewable)}
                >
                  {existingId !== undefined
                    ? t('community.openInLibrary')
                    : t('common.viewSynopsis')}
                </button>
                <button
                  type="button"
                  className={`add-button search-add-button ${existingId !== undefined ? 'add-button-added' : ''}`}
                  onClick={() => onAddBook(previewable)}
                  disabled={busy || existingId !== undefined}
                >
                  {existingId !== undefined ? t('common.inLibrary') : t('common.addShort')}
                </button>
              </div>
            )}
          </div>
        </div>
      </article>
    )
  }

  function renderReviewCard(review: CommunityReviewItem, keyPrefix = 'rev') {
    const previewable = reviewItemToOpenLibraryBook(review)
    const isMine = currentUsername === review.username
    const spoilerHidden =
      review.contains_spoilers && !revealedSpoilers[review.id]
    const formattedDate = new Date(review.created_at).toLocaleDateString(locale)

    return (
      <article className="review-card community-review-card" key={`${keyPrefix}-${review.id}`}>
        <button
          type="button"
          className="cover-trigger"
          disabled={!previewable}
          onClick={() => handleOpenCommunityBook(previewable)}
          aria-label={t('library.viewSynopsisAria', {
            title: review.book_title,
          })}
        >
          <BookCover
            book={{
              title: review.book_title,
              cover_url: review.book_cover_url,
            }}
          />
        </button>
        <div className="community-review-body">
          <div className="review-card-top">
            <div className="review-author-line">
              <button
                type="button"
                className="author-profile-link"
                onClick={() => onViewUserProfile(review.username)}
              >
                {review.display_name || `@${review.username}`}
              </button>
              <span className="review-date">@{review.username}</span>
              {isMine && <span className="mine-badge">{t('common.you')}</span>}
            </div>
            <span className="review-date">{formattedDate}</span>
          </div>

          <button
            type="button"
            className="title-trigger community-review-book-title"
            disabled={!previewable}
            onClick={() => handleOpenCommunityBook(previewable)}
          >
            <h5>{review.book_title}</h5>
          </button>

          {review.rating !== null && (
            <div
              className="review-stars"
              aria-label={t('preview.starsAria', {
                rating: review.rating,
              })}
            >
              {'★'.repeat(review.rating)}
              {'☆'.repeat(5 - review.rating)}
            </div>
          )}

          {review.content &&
            (spoilerHidden ? (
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
        </div>
      </article>
    )
  }

  function renderReaderCard(reader: CommunityReaderItem, keyPrefix = 'reader') {
    const label = reader.display_name || reader.username
    const initial = label.charAt(0).toUpperCase()
    const isMine = currentUsername === reader.username

    return (
      <button
        type="button"
        className="community-reader-card"
        key={`${keyPrefix}-${reader.username}`}
        onClick={() => onViewUserProfile(reader.username)}
      >
        <span className="community-reader-avatar" aria-hidden="true">
          {initial}
        </span>
        <div className="community-reader-info">
          <div className="community-reader-top">
            <strong>{label}</strong>
            <span className="profile-handle">@{reader.username}</span>
            {isMine && <span className="mine-badge">{t('common.you')}</span>}
          </div>
          {reader.favorite_genre && (
            <span className="community-reader-genre">{reader.favorite_genre}</span>
          )}
          {reader.bio && <p className="community-reader-bio">{reader.bio}</p>}
          {reader.currently_reading_title && (
            <span className="community-reader-current">
              {t('community.readerCurrentlyReading', {
                title: reader.currently_reading_title,
              })}
            </span>
          )}
          <div className="community-reader-meta">
            <span>{t('community.readerBooks', { count: reader.books_count })}</span>
            <span>{t('community.readerFinished', { count: reader.finished_count })}</span>
            <span>
              {reader.reviews_count === 1
                ? t('community.reviewsCountOne')
                : t('community.reviewsCountMany', { count: reader.reviews_count })}
            </span>
          </div>
        </div>
      </button>
    )
  }

  return (
    <div className="community-dashboard">
      <div className="home-welcome">
        <div>
          <span className="section-kicker">{t('community.kicker')}</span>
          <h3>{t('community.title')}</h3>
          <p>{t('community.subtitle')}</p>
        </div>
        <div className="community-header-actions">
          {onGoToLibrary && (
            <button
              type="button"
              className="primary-button home-cta-button"
              onClick={onGoToLibrary}
            >
              {t('community.goToLibrary')}
            </button>
          )}
        </div>
      </div>

      {error ? (
        <div className="recommendations-empty">
          <p>{error}</p>
          <button type="button" className="text-button" onClick={onRefresh}>
            {t('common.retry')}
          </button>
        </div>
      ) : loading && !overview ? (
        <div className="recommendations-empty">
          <p>{t('community.loading')}</p>
        </div>
      ) : overview ? (
        <>
          <div className="community-stats-grid" aria-label={t('community.kicker')}>
            <button
              type="button"
              className={`stat-card stat-card-interactive ${activeSection === 'readers' ? 'active' : ''}`}
              aria-pressed={activeSection === 'readers'}
              onClick={() => handleSelectStatCard('readers')}
            >
              <strong>{overview.stats.total_readers.toLocaleString(locale)}</strong>
              <span>{t('community.statReaders')}</span>
              <span className="stat-card-hint">{t('community.cardActionHint')}</span>
            </button>
            <button
              type="button"
              className={`stat-card stat-card-interactive ${activeSection === 'books' ? 'active' : ''}`}
              aria-pressed={activeSection === 'books'}
              onClick={() => handleSelectStatCard('books')}
            >
              <strong>{overview.stats.total_books.toLocaleString(locale)}</strong>
              <span>{t('community.statBooks')}</span>
              <span className="stat-card-hint">{t('community.cardActionHint')}</span>
            </button>
            <button
              type="button"
              className={`stat-card stat-card-interactive ${activeSection === 'reviews' ? 'active' : ''}`}
              aria-pressed={activeSection === 'reviews'}
              onClick={() => handleSelectStatCard('reviews')}
            >
              <strong>{overview.stats.total_reviews.toLocaleString(locale)}</strong>
              <span>{t('community.statReviews')}</span>
              <span className="stat-card-hint">{t('community.cardActionHint')}</span>
            </button>
            <button
              type="button"
              className={`stat-card stat-card-interactive ${activeSection === 'reading' ? 'active' : ''}`}
              aria-pressed={activeSection === 'reading'}
              onClick={() => handleSelectStatCard('reading')}
            >
              <strong>{overview.stats.currently_reading_now.toLocaleString(locale)}</strong>
              <span>{t('community.statReadingNow')}</span>
              <span className="stat-card-hint">{t('community.cardActionHint')}</span>
            </button>
          </div>

          {activeSection && (
            <section className="community-explorer-panel" aria-live="polite">
              <div className="community-explorer-header">
                <div>
                  <span className="section-kicker">{t('community.kicker')}</span>
                  <h4>{getBrowseTitle(activeSection)}</h4>
                  {browseData && (
                    <span className="home-block-meta">
                      {t('community.browseCount', {
                        shown: getLoadedCount(browseData),
                        total: browseData.total,
                      })}
                    </span>
                  )}
                </div>
                <div className="community-explorer-controls">
                  <form
                    className="community-explorer-search"
                    onSubmit={handleBrowseSearch}
                  >
                    <input
                      type="search"
                      value={browseQuery}
                      onChange={(event) => setBrowseQuery(event.target.value)}
                      placeholder={t('community.browseFilterPlaceholder')}
                      aria-label={t('community.browseFilterAria')}
                    />
                    <button
                      type="submit"
                      className="text-button"
                      disabled={browseLoading}
                    >
                      {t('library.exploreBooks')}
                    </button>
                  </form>
                  <button
                    type="button"
                    className="modal-close-button"
                    aria-label={t('common.close')}
                    onClick={() => setActiveSection(null)}
                  >
                    ×
                  </button>
                </div>
              </div>

              {browseError ? (
                <div className="recommendations-empty">
                  <p>{browseError}</p>
                </div>
              ) : browseLoading && !browseData ? (
                <div className="recommendations-empty">
                  <p>{t('common.loading')}</p>
                </div>
              ) : browseData ? (
                <>
                  {browseData.section === 'books' &&
                    (browseData.books.length === 0 ? (
                      <div className="reread-empty-hint">{t('community.browseEmpty')}</div>
                    ) : (
                      <div className="row g-3">
                        {browseData.books.map((item) =>
                          renderBookCard(item, undefined, 'browse'),
                        )}
                      </div>
                    ))}

                  {browseData.section === 'readers' &&
                    (browseData.readers.length === 0 ? (
                      <div className="reread-empty-hint">{t('community.browseEmpty')}</div>
                    ) : (
                      <div className="row g-3">
                        {browseData.readers.map((reader) => (
                          <div className="col-12 col-md-6" key={`browse-r-${reader.username}`}>
                            {renderReaderCard(reader, 'browse')}
                          </div>
                        ))}
                      </div>
                    ))}

                  {browseData.section === 'reviews' &&
                    (browseData.reviews.length === 0 ? (
                      <div className="reread-empty-hint">{t('community.browseEmpty')}</div>
                    ) : (
                      <div className="reviews-list">
                        {browseData.reviews.map((review) =>
                          renderReviewCard(review, 'browse'),
                        )}
                      </div>
                    ))}

                  {browseData.section === 'reading' &&
                    (browseData.reading_now.length === 0 ? (
                      <div className="reread-empty-hint">{t('community.readingEmpty')}</div>
                    ) : (
                      <div className="row g-3">
                        {browseData.reading_now.map((item) => {
                          const previewable = readingItemToOpenLibraryBook(item)
                          const existingId = item.open_library_id
                            ? entryIdByOpenLibraryId.get(item.open_library_id)
                            : undefined
                          const percent =
                            item.total_pages && item.total_pages > 0
                              ? Math.min(
                                  100,
                                  Math.round((item.current_page / item.total_pages) * 100),
                                )
                              : null

                          return (
                            <article
                              className="col-12 col-md-6 col-xl-4"
                              key={`reading-${item.entry_id}`}
                            >
                              <div className="book-card h-100">
                                <button
                                  type="button"
                                  className="cover-trigger"
                                  disabled={!previewable}
                                  onClick={() => handleOpenCommunityBook(previewable)}
                                  aria-label={t('library.viewSynopsisAria', {
                                    title: item.book_title,
                                  })}
                                >
                                  <BookCover
                                    book={{
                                      title: item.book_title,
                                      cover_url: item.book_cover_url,
                                    }}
                                  />
                                </button>
                                <div className="book-info">
                                  <div className="card-top-row">
                                    <span
                                      className={`status-pill ${item.re_read_count > 0 ? 'status-rereading' : 'status-reading'}`}
                                    >
                                      {item.re_read_count > 0
                                        ? t('status.rereading')
                                        : t('status.reading')}
                                    </span>
                                    <button
                                      type="button"
                                      className="author-profile-link"
                                      onClick={() => onViewUserProfile(item.username)}
                                    >
                                      @{item.username}
                                    </button>
                                  </div>

                                  <button
                                    type="button"
                                    className="title-trigger"
                                    disabled={!previewable}
                                    onClick={() => handleOpenCommunityBook(previewable)}
                                  >
                                    <h4>{item.book_title}</h4>
                                  </button>
                                  <p>
                                    {item.book_authors.join(', ') ||
                                      t('common.unknownAuthor')}
                                  </p>

                                  {percent !== null && item.total_pages && (
                                    <div className="progress-block">
                                      <div className="progress-meta">
                                        <span>
                                          {item.current_page} /{' '}
                                          {t('common.pagesShort', {
                                            count: item.total_pages,
                                          })}
                                        </span>
                                        <span>{percent}%</span>
                                      </div>
                                      <div className="progress-track" aria-hidden="true">
                                        <div
                                          className="progress-fill"
                                          style={{ width: `${percent}%` }}
                                        />
                                      </div>
                                    </div>
                                  )}

                                  {previewable && (
                                    <div className="card-actions search-card-actions">
                                      <button
                                        type="button"
                                        className="card-link-button"
                                        onClick={() =>
                                          handleOpenCommunityBook(previewable)
                                        }
                                      >
                                        {existingId !== undefined
                                          ? t('community.openInLibrary')
                                          : t('common.viewSynopsis')}
                                      </button>
                                      <button
                                        type="button"
                                        className={`add-button search-add-button ${existingId !== undefined ? 'add-button-added' : ''}`}
                                        onClick={() => onAddBook(previewable)}
                                        disabled={busy || existingId !== undefined}
                                      >
                                        {existingId !== undefined
                                          ? t('common.inLibrary')
                                          : t('common.addShort')}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </article>
                          )
                        })}
                      </div>
                    ))}

                  {getLoadedCount(browseData) < browseData.total && (
                    <div className="community-explorer-more">
                      <button
                        type="button"
                        className="text-button"
                        disabled={browseLoading}
                        onClick={() =>
                          void loadBrowseSection(browseData.section, {
                            query: browseQuery,
                            offset: getLoadedCount(browseData),
                            append: true,
                          })
                        }
                      >
                        {browseLoading
                          ? t('common.loading')
                          : t('community.browseLoadMore')}
                      </button>
                    </div>
                  )}
                </>
              ) : null}
            </section>
          )}

          {/* Global top-rated books */}
          <section className="community-block" aria-labelledby="community-top-rated">
            <div className="home-block-header">
              <div>
                <span className="section-kicker">{t('community.topRatedKicker')}</span>
                <h4 id="community-top-rated">{t('community.topRatedTitle')}</h4>
              </div>
            </div>
            {overview.top_rated_books.length === 0 ? (
              <div className="reread-empty-hint">{t('community.topRatedEmpty')}</div>
            ) : (
              <div className="row g-3">
                {overview.top_rated_books.map((item, index) =>
                  renderBookCard(item, index + 1, 'top'),
                )}
              </div>
            )}
          </section>

          {/* Popular / most shelved books */}
          <section className="community-block" aria-labelledby="community-popular">
            <div className="home-block-header">
              <div>
                <span className="section-kicker">{t('community.popularKicker')}</span>
                <h4 id="community-popular">{t('community.popularTitle')}</h4>
              </div>
            </div>
            {overview.popular_books.length === 0 ? (
              <div className="reread-empty-hint">{t('community.popularEmpty')}</div>
            ) : (
              <div className="row g-3">
                {overview.popular_books.map((item) =>
                  renderBookCard(item, undefined, 'pop'),
                )}
              </div>
            )}
          </section>

          {/* Recent reviews + Public readers */}
          <div className="row g-4 align-items-start community-block">
            <section className="col-12 col-lg-7" aria-labelledby="community-reviews">
              <div className="home-block-header">
                <div>
                  <span className="section-kicker">{t('community.reviewsKicker')}</span>
                  <h4 id="community-reviews">{t('community.reviewsTitle')}</h4>
                </div>
              </div>

              {overview.recent_reviews.length === 0 ? (
                <div className="reread-empty-hint">{t('community.reviewsEmpty')}</div>
              ) : (
                <div className="reviews-list">
                  {overview.recent_reviews.map((review) => renderReviewCard(review))}
                </div>
              )}
            </section>

            <section className="col-12 col-lg-5" aria-labelledby="community-readers">
              <div className="home-block-header">
                <div>
                  <span className="section-kicker">{t('community.readersKicker')}</span>
                  <h4 id="community-readers">{t('community.readersTitle')}</h4>
                </div>
              </div>

              <form
                className="community-reader-lookup"
                onSubmit={handleReaderLookupSubmit}
              >
                <input
                  type="text"
                  value={readerLookup}
                  onChange={(event) => setReaderLookup(event.target.value)}
                  placeholder={t('community.searchReaderPlaceholder')}
                  aria-label={t('community.searchReaderAria')}
                />
                <button
                  type="submit"
                  className="text-button"
                  disabled={!readerLookup.trim()}
                >
                  {t('community.visitReader')}
                </button>
              </form>

              {overview.readers.length === 0 ? (
                <div className="reread-empty-hint">{t('community.readersEmpty')}</div>
              ) : (
                <div className="community-readers-list">
                  {overview.readers.map((reader) => renderReaderCard(reader))}
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  )
}

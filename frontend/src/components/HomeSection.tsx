import { useState } from 'react'
import type { FormEvent } from 'react'
import { useI18n } from '../i18n/useI18n'
import type {
  LibraryEntry,
  OpenLibraryBook,
  ReadingStatus,
  RecommendationItem,
  UserProfile,
  WorkspaceTab,
} from '../types/api'
import { BookCover } from './BookCover'

const CURRENT_YEAR = new Date().getFullYear()

interface HomeSectionProps {
  user: UserProfile | null
  library: LibraryEntry[]
  totalLibraryCount?: number
  finishedThisYearCount?: number
  counts: Record<ReadingStatus, number>
  totalPagesRead: number
  rereadCount: number
  recommendations: RecommendationItem[]
  existingOpenLibraryIds: Set<string>
  busy: boolean
  onSelectEntry: (entry: LibraryEntry) => void
  onQuickProgress: (entry: LibraryEntry, currentPage: number) => Promise<void>
  onUpdateStatus: (entry: LibraryEntry, status: ReadingStatus) => void
  onOpenProfile: () => void
  onConfigureGoal?: () => void
  onNavigateTab: (tab: WorkspaceTab) => void
  onPreviewBook: (book: OpenLibraryBook) => void
  onAddBook: (book: OpenLibraryBook) => void
}

export function HomeSection({
  user,
  library,
  totalLibraryCount,
  finishedThisYearCount,
  counts,
  totalPagesRead,
  rereadCount,
  recommendations,
  existingOpenLibraryIds,
  busy,
  onSelectEntry,
  onQuickProgress,
  onUpdateStatus,
  onOpenProfile,
  onConfigureGoal,
  onNavigateTab,
  onPreviewBook,
  onAddBook,
}: HomeSectionProps) {
  const { language, locale, t, getStatusLabel } = useI18n()
  const [quickPages, setQuickPages] = useState<Record<number, string>>({})
  const [savingPageId, setSavingPageId] = useState<number | null>(null)

  const displayName = user?.display_name || user?.username || ''
  const readingEntries = library.filter((entry) => entry.status === 'reading')
  const upNextEntries = library
    .filter((entry) => entry.status === 'want_to_read')
    .slice(0, 4)
  const topRecommendations = recommendations.slice(0, 3)

  const finishedThisYear =
    finishedThisYearCount ??
    library.filter(
      (entry) =>
        entry.status === 'finished' &&
        entry.finish_date !== null &&
        entry.finish_date.startsWith(String(CURRENT_YEAR)),
    ).length
  const libraryTotal = totalLibraryCount ?? library.length

  const annualGoal = user?.annual_reading_goal ?? null
  const goalPercent =
    annualGoal && annualGoal > 0
      ? Math.min(100, Math.round((finishedThisYear / annualGoal) * 100))
      : null

  function formatRecommendationReason(item: RecommendationItem): string {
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

  async function handleQuickProgressSubmit(
    event: FormEvent<HTMLFormElement>,
    entry: LibraryEntry,
  ) {
    event.preventDefault()
    const rawValue = quickPages[entry.id] ?? String(entry.current_page)
    const parsed = Number.parseInt(rawValue, 10)
    if (Number.isNaN(parsed) || parsed < 0) return
    setSavingPageId(entry.id)
    try {
      await onQuickProgress(entry, parsed)
      setQuickPages((current) => {
        const next = { ...current }
        delete next[entry.id]
        return next
      })
    } finally {
      setSavingPageId(null)
    }
  }

  return (
    <div className="home-dashboard">
      <div className="home-welcome">
        <div>
          <h3>
            {displayName
              ? t('home.greeting', { name: displayName })
              : t('home.greetingDefault')}
          </h3>
          <p>{t('home.subtitle')}</p>
        </div>
        <button type="button" className="text-button" onClick={onOpenProfile}>
          {t('home.openProfile')}
        </button>
      </div>

      <div className="row g-4 align-items-start">
        {/* Left: Currently reading spotlight */}
        <div className="col-12 col-lg-8">
          <div className="home-block-header">
            <div>
              <span className="section-kicker">{t('home.currentlyReadingKicker')}</span>
              <h4>{t('home.currentlyReadingTitle')}</h4>
            </div>
            {readingEntries.length > 0 && (
              <span className="home-block-meta">
                {t('home.currentlyReadingCount', { count: readingEntries.length })}
              </span>
            )}
          </div>

          {readingEntries.length === 0 ? (
            <div className="empty-library home-empty-card">
              <div className="empty-icon">✳</div>
              <h3>{t('home.emptyReadingTitle')}</h3>
              <p>{t('home.emptyReadingBody')}</p>
              <div className="home-empty-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => onNavigateTab('library')}
                >
                  {t('home.goToLibrary')}
                </button>
                <button
                  type="button"
                  className="primary-button home-cta-button"
                  onClick={() => onNavigateTab('discover')}
                >
                  {t('home.goToDiscover')}
                </button>
              </div>
            </div>
          ) : (
            <div className="home-spotlight-list">
              {readingEntries.map((entry) => {
                const totalPages = entry.book.total_pages
                const isRereading = entry.re_read_count > 0
                const percent =
                  totalPages && totalPages > 0
                    ? Math.min(100, Math.round((entry.current_page / totalPages) * 100))
                    : null
                const quickPageValue = quickPages[entry.id] ?? String(entry.current_page)

                return (
                  <article className="book-card home-spotlight-card" key={entry.id}>
                    <button
                      type="button"
                      className="cover-trigger"
                      onClick={() => onSelectEntry(entry)}
                      aria-label={t('library.viewDetailsAria', { title: entry.book.title })}
                    >
                      <BookCover book={entry.book} />
                    </button>
                    <div className="book-info">
                      <div className="card-top-row">
                        <span
                          className={`status-pill ${isRereading ? 'status-rereading' : 'status-reading'}`}
                        >
                          {isRereading
                            ? t('reread.rereadingCycle', { cycle: entry.re_read_count + 1 })
                            : getStatusLabel('reading')}
                        </span>
                        {entry.start_date && (
                          <span className="book-year">
                            {t('library.startDate', { date: entry.start_date })}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        className="title-trigger"
                        onClick={() => onSelectEntry(entry)}
                      >
                        <h4>{entry.book.title}</h4>
                      </button>
                      <p>{entry.book.author_names.join(', ') || t('common.unknownAuthor')}</p>

                      {totalPages !== null ? (
                        <>
                          <div className="progress-block">
                            <div className="progress-meta">
                              <span>
                                {entry.current_page} /{' '}
                                {t('common.pagesShort', { count: totalPages })}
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
                          <form
                            className="quick-progress-form"
                            onSubmit={(event) => handleQuickProgressSubmit(event, entry)}
                          >
                            <input
                              type="number"
                              className="quick-progress-input"
                              min={0}
                              max={totalPages}
                              value={quickPageValue}
                              aria-label={t('library.quickPageAria', {
                                title: entry.book.title,
                              })}
                              onChange={(event) =>
                                setQuickPages((current) => ({
                                  ...current,
                                  [entry.id]: event.target.value,
                                }))
                              }
                            />
                            <button
                              type="submit"
                              className="quick-progress-button"
                              disabled={
                                savingPageId === entry.id ||
                                quickPageValue === String(entry.current_page)
                              }
                            >
                              {savingPageId === entry.id ? '...' : t('library.savePage')}
                            </button>
                          </form>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="missing-pages-hint"
                          onClick={() => onSelectEntry(entry)}
                        >
                          {t('library.missingPagesHint')}
                        </button>
                      )}

                      <div className="card-actions">
                        <button
                          type="button"
                          className="card-link-button"
                          onClick={() => onSelectEntry(entry)}
                        >
                          {t('common.detailsAndReviews')}
                        </button>
                        <button
                          type="button"
                          className="card-link-button home-finish-button"
                          onClick={() => onUpdateStatus(entry, 'finished')}
                        >
                          {t('home.markFinished')}
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>

        {/* Right: Annual reading goal & quick stats */}
        <aside className="col-12 col-lg-4 home-sidebar">
          <div className="goal-card">
            {annualGoal && goalPercent !== null ? (
              <>
                <div className="goal-card-top">
                  <div>
                    <span className="section-kicker">
                      {t('home.goalKicker', { year: CURRENT_YEAR })}
                    </span>
                    <h3>{t('home.goalTitle')}</h3>
                  </div>
                  <span className="goal-percent">{goalPercent}%</span>
                </div>
                <div className="progress-track goal-track" aria-hidden="true">
                  <div className="progress-fill" style={{ width: `${goalPercent}%` }} />
                </div>
                <div className="home-goal-footer">
                  <span>
                    {t('home.goalSummary', {
                      finished: finishedThisYear,
                      goal: annualGoal,
                    })}
                  </span>
                  <button
                    type="button"
                    className="card-link-button"
                    onClick={onConfigureGoal ?? onOpenProfile}
                  >
                    {t('home.editGoal')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="section-kicker">
                  {t('home.goalKicker', { year: CURRENT_YEAR })}
                </span>
                <h3>{t('home.goalUnsetTitle', { year: CURRENT_YEAR })}</h3>
                <p className="panel-hint">{t('home.goalUnsetBody')}</p>
                <button
                  type="button"
                  className="text-button align-self-start"
                  onClick={onConfigureGoal ?? onOpenProfile}
                >
                  {t('home.setGoal')}
                </button>
              </>
            )}
          </div>

          <div className="home-stats-grid" aria-label={t('profile.statsAria')}>
            <div className="stat-card">
              <strong>{libraryTotal}</strong>
              <span>{t('home.statBooks')}</span>
            </div>
            <div className="stat-card">
              <strong>{counts.finished}</strong>
              <span>{t('home.statFinished')}</span>
            </div>
            <div className="stat-card">
              <strong>{totalPagesRead.toLocaleString(locale)}</strong>
              <span>{t('home.statPages')}</span>
            </div>
            <div className="stat-card">
              <strong>{rereadCount}</strong>
              <span>{t('home.statRereads')}</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Up Next */}
      <section className="home-sub-section" aria-labelledby="home-up-next-heading">
        <div className="home-block-header">
          <div>
            <span className="section-kicker">{t('home.upNextKicker')}</span>
            <h4 id="home-up-next-heading">{t('home.upNextTitle')}</h4>
          </div>
          <button
            type="button"
            className="card-link-button"
            onClick={() => onNavigateTab('library')}
          >
            {t('home.seeAllLibrary')}
          </button>
        </div>

        {upNextEntries.length === 0 ? (
          <div className="reread-empty-hint">{t('home.emptyUpNext')}</div>
        ) : (
          <div className="row g-3">
            {upNextEntries.map((entry) => (
              <article className="col-12 col-sm-6 col-xl-3" key={entry.id}>
                <div className="book-card home-upnext-card h-100">
                  <button
                    type="button"
                    className="cover-trigger"
                    onClick={() => onSelectEntry(entry)}
                    aria-label={t('library.viewDetailsAria', { title: entry.book.title })}
                  >
                    <BookCover book={entry.book} />
                  </button>
                  <div className="book-info">
                    <button
                      type="button"
                      className="title-trigger"
                      onClick={() => onSelectEntry(entry)}
                    >
                      <h4>{entry.book.title}</h4>
                    </button>
                    <p>{entry.book.author_names.join(', ') || t('common.unknownAuthor')}</p>
                    {entry.book.total_pages && (
                      <span className="book-year">
                        {t('common.pagesShort', { count: entry.book.total_pages })}
                      </span>
                    )}
                    <div className="card-actions search-card-actions">
                      <button
                        type="button"
                        className="card-link-button"
                        onClick={() => onUpdateStatus(entry, 'reading')}
                      >
                        {t('home.startReading')}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Recommendations teaser */}
      {topRecommendations.length > 0 && (
        <section className="home-sub-section" aria-labelledby="home-recs-heading">
          <div className="home-block-header">
            <div>
              <span className="section-kicker">{t('home.recsKicker')}</span>
              <h4 id="home-recs-heading">{t('home.recsTitle')}</h4>
            </div>
            <button
              type="button"
              className="card-link-button"
              onClick={() => onNavigateTab('discover')}
            >
              {t('home.seeAllDiscover')}
            </button>
          </div>

          <div className="row g-3">
            {topRecommendations.map((item) => {
              const { book } = item
              const alreadyInLibrary = existingOpenLibraryIds.has(book.open_library_id)

              return (
                <article className="col-12 col-md-4" key={book.open_library_id}>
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
                      <span className="recommendation-reason">
                        {formatRecommendationReason(item)}
                      </span>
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
        </section>
      )}
    </div>
  )
}

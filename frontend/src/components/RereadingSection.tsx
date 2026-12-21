import { useI18n } from '../i18n/useI18n'
import type { LibraryEntry } from '../types/api'
import { BookCover } from './BookCover'

interface RereadingSectionProps {
  entries: LibraryEntry[]
  hasFinishedBooks: boolean
  busy: boolean
  standalone?: boolean
  onSelectEntry: (entry: LibraryEntry) => void
  onStartReread: (entry: LibraryEntry) => Promise<void>
}

export function RereadingSection({
  entries,
  hasFinishedBooks,
  busy,
  standalone = false,
  onSelectEntry,
  onStartReread,
}: RereadingSectionProps) {
  const { t } = useI18n()

  if (!standalone && entries.length === 0 && !hasFinishedBooks) return null

  const activeRereads = entries.filter((entry) => entry.status === 'reading')
  const pastRereads = entries.filter((entry) => entry.status !== 'reading')
  const ordered = [...activeRereads, ...pastRereads]

  return (
    <section
      className={`reread-section ${standalone ? 'section-panel-flush' : ''}`}
      aria-labelledby="reread-section-heading"
    >
      <div className="subsection-title">
        <div>
          <span className="section-kicker">{t('reread.kicker')}</span>
          <h3 id="reread-section-heading" className="reread-heading">
            {t('reread.heading')}
          </h3>
        </div>
        <span>
          {activeRereads.length > 0
            ? t('reread.activeSummary', {
                active: activeRereads.length,
                total: entries.length,
              })
            : t('reread.totalSummary', { total: entries.length })}
        </span>
      </div>

      {ordered.length === 0 ? (
        <div className="reread-empty-hint">
          {hasFinishedBooks ? (
            <span>
              {t('reread.emptyBefore')} <strong>{t('common.rereadAction')}</strong>{' '}
              {t('reread.emptyAfter')}
            </span>
          ) : (
            <span>{t('reread.emptyNoFinished')}</span>
          )}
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
                    aria-label={t('library.viewDetailsAria', { title: entry.book.title })}
                  >
                    <BookCover book={entry.book} />
                  </button>
                  <div className="book-info">
                    <span
                      className={`status-pill ${isActivelyRereading ? 'status-rereading' : 'status-finished'}`}
                    >
                      {isActivelyRereading
                        ? t('reread.rereadingCycle', { cycle: entry.re_read_count + 1 })
                        : entry.re_read_count === 1
                          ? t('reread.rereadCountOne')
                          : t('reread.rereadCountMany', { count: entry.re_read_count })}
                    </span>
                    <button
                      type="button"
                      className="title-trigger"
                      onClick={() => onSelectEntry(entry)}
                    >
                      <h4>{entry.book.title}</h4>
                    </button>
                    <p>{entry.book.author_names.join(', ') || t('common.unknownAuthor')}</p>

                    {percent !== null && (
                      <div className="progress-block">
                        <div className="progress-meta">
                          <span>
                            {totalPages
                              ? `${entry.status === 'finished' ? totalPages : entry.current_page} / ${t('common.pagesShort', { count: totalPages })}`
                              : t('common.completed')}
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
                        {t('common.detailsAndReviews')}
                      </button>
                      {entry.status === 'finished' && (
                        <button
                          type="button"
                          className="card-link-button"
                          disabled={busy}
                          onClick={() => onStartReread(entry)}
                        >
                          {t('common.rereadAction')}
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

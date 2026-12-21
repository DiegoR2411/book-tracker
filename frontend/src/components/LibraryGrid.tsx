import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useI18n } from '../i18n/useI18n'
import { orderedStatuses } from '../types/api'
import type {
  LibraryEntry,
  LibrarySort,
  LibraryViewMode,
  ReadingStatus,
  Shelf,
  StatusFilter,
} from '../types/api'
import { BookCover } from './BookCover'

const VIEW_MODE_STORAGE_KEY = 'book-tracker-view-mode'
const GRID_PAGE_SIZE = 12
const COMPACT_PAGE_SIZE = 20
const SHELF_COLORS = [
  '#2c528c',
  '#1f6b3e',
  '#56428c',
  '#9c4a2d',
  '#187070',
  '#a66a12',
]

type PageItem = number | 'ellipsis-left' | 'ellipsis-right'

function buildPageItems(current: number, total: number): PageItem[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1)
  }

  const items: PageItem[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)

  if (start > 2) items.push('ellipsis-left')
  for (let pageNumber = start; pageNumber <= end; pageNumber += 1) {
    items.push(pageNumber)
  }
  if (end < total - 1) items.push('ellipsis-right')
  items.push(total)

  return items
}

interface LibraryGridProps {
  library: LibraryEntry[]
  filteredLibrary: LibraryEntry[]
  totalLibraryCount?: number
  totalFilteredCount?: number
  currentPage?: number
  onPageChange?: (page: number) => void
  viewMode?: LibraryViewMode
  onViewModeChange?: (mode: LibraryViewMode) => void
  loading?: boolean
  statusFilter: StatusFilter
  libraryQuery: string
  sortBy: LibrarySort
  counts: Record<ReadingStatus, number>
  rereadCount: number
  shelves?: Shelf[]
  selectedShelfId?: number | null
  onSelectShelf?: (shelfId: number | null) => void
  onCreateShelf?: (name: string, color: string) => Promise<void>
  onDeleteShelf?: (shelf: Shelf) => Promise<void>
  onStatusFilterChange: (filter: StatusFilter) => void
  onLibraryQueryChange: (value: string) => void
  onSortByChange: (sort: LibrarySort) => void
  onUpdateStatus: (entry: LibraryEntry, status: ReadingStatus) => void
  onQuickProgress: (entry: LibraryEntry, currentPage: number) => Promise<void>
  onStartReread: (entry: LibraryEntry) => Promise<void>
  onExportCsv: () => void
  onOpenImportCsv?: () => void
  onSelectEntry: (entry: LibraryEntry) => void
  onRemoveEntry: (entry: LibraryEntry) => Promise<void>
}

export function LibraryGrid({
  library,
  filteredLibrary,
  totalLibraryCount,
  totalFilteredCount,
  currentPage: controlledPage,
  onPageChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  loading = false,
  statusFilter,
  libraryQuery,
  sortBy,
  counts,
  rereadCount,
  shelves = [],
  selectedShelfId = null,
  onSelectShelf,
  onCreateShelf,
  onDeleteShelf,
  onStatusFilterChange,
  onLibraryQueryChange,
  onSortByChange,
  onUpdateStatus,
  onQuickProgress,
  onStartReread,
  onExportCsv,
  onOpenImportCsv,
  onSelectEntry,
  onRemoveEntry,
}: LibraryGridProps) {
  const { t, getStatusLabel } = useI18n()
  const topRef = useRef<HTMLDivElement | null>(null)
  const [internalViewMode, setInternalViewMode] = useState<LibraryViewMode>(() =>
    localStorage.getItem(VIEW_MODE_STORAGE_KEY) === 'compact' ? 'compact' : 'grid',
  )
  const [internalPage, setInternalPage] = useState(1)
  const [confirmingId, setConfirmingId] = useState<number | null>(null)
  const [removingId, setRemovingId] = useState<number | null>(null)
  const [rereadingId, setRereadingId] = useState<number | null>(null)
  const [quickPages, setQuickPages] = useState<Record<number, string>>({})
  const [savingPageId, setSavingPageId] = useState<number | null>(null)
  const [creatingShelf, setCreatingShelf] = useState(false)
  const [newShelfName, setNewShelfName] = useState('')
  const [newShelfColor, setNewShelfColor] = useState(SHELF_COLORS[0])
  const [savingShelf, setSavingShelf] = useState(false)
  const [deletingShelfId, setDeletingShelfId] = useState<number | null>(null)

  const isServerPaginated = totalFilteredCount !== undefined && onPageChange !== undefined
  const viewMode = controlledViewMode ?? internalViewMode
  const libraryTotal = totalLibraryCount ?? library.length
  const filteredTotal = totalFilteredCount ?? filteredLibrary.length
  const pageSize = viewMode === 'compact' ? COMPACT_PAGE_SIZE : GRID_PAGE_SIZE
  const totalPagesCount = Math.max(1, Math.ceil(filteredTotal / pageSize))
  const activePage = controlledPage ?? internalPage
  const currentPage = Math.min(Math.max(1, activePage), totalPagesCount)
  const rangeStart = (currentPage - 1) * pageSize
  const paginatedLibrary = isServerPaginated
    ? filteredLibrary
    : filteredLibrary.slice(rangeStart, rangeStart + pageSize)
  const showingStart = filteredTotal === 0 ? 0 : rangeStart + 1
  const showingEnd = Math.min(filteredTotal, rangeStart + paginatedLibrary.length)
  const pageItems = buildPageItems(currentPage, totalPagesCount)

  function handleViewModeChange(nextMode: LibraryViewMode) {
    if (onViewModeChange) {
      onViewModeChange(nextMode)
    } else {
      setInternalViewMode(nextMode)
    }
    if (onPageChange) {
      onPageChange(1)
    } else {
      setInternalPage(1)
    }
    localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextMode)
  }

  function handlePageChange(nextPage: number) {
    const clamped = Math.max(1, Math.min(totalPagesCount, nextPage))
    if (onPageChange) {
      onPageChange(clamped)
    } else {
      setInternalPage(clamped)
    }
    if (topRef.current && typeof topRef.current.scrollIntoView === 'function') {
      const rect = topRef.current.getBoundingClientRect()
      if (rect.top < 0) {
        topRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }

  function handleFilterSelect(filter: StatusFilter) {
    if (onPageChange) {
      onPageChange(1)
    } else {
      setInternalPage(1)
    }
    onStatusFilterChange(filter)
  }

  function handleQueryChange(value: string) {
    if (onPageChange) {
      onPageChange(1)
    } else {
      setInternalPage(1)
    }
    onLibraryQueryChange(value)
  }

  function handleSortChange(sort: LibrarySort) {
    if (onPageChange) {
      onPageChange(1)
    } else {
      setInternalPage(1)
    }
    onSortByChange(sort)
  }

  function handleShelfFilterSelect(shelfId: number | null) {
    if (onPageChange) {
      onPageChange(1)
    } else {
      setInternalPage(1)
    }
    onSelectShelf?.(shelfId)
  }

  async function handleCreateShelfSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleaned = newShelfName.trim()
    if (!cleaned || !onCreateShelf) return
    setSavingShelf(true)
    try {
      await onCreateShelf(cleaned, newShelfColor)
      setNewShelfName('')
      setCreatingShelf(false)
    } finally {
      setSavingShelf(false)
    }
  }

  async function handleDeleteShelfClick(shelf: Shelf) {
    if (!onDeleteShelf) return
    setDeletingShelfId(shelf.id)
    try {
      await onDeleteShelf(shelf)
    } finally {
      setDeletingShelfId(null)
    }
  }

  function getShelfBookCount(shelf: Shelf): number {
    if (isServerPaginated) return shelf.book_count
    return library.filter((entry) =>
      (entry.shelves ?? []).some((tag) => tag.id === shelf.id),
    ).length
  }

  async function handleConfirmRemove(entry: LibraryEntry) {
    setRemovingId(entry.id)
    try {
      await onRemoveEntry(entry)
      setConfirmingId(null)
    } finally {
      setRemovingId(null)
    }
  }

  async function handleStartReread(entry: LibraryEntry) {
    setRereadingId(entry.id)
    try {
      await onStartReread(entry)
    } finally {
      setRereadingId(null)
    }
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

  function renderEntryMeta(entry: LibraryEntry) {
    const totalPages = entry.book.total_pages
    const isFinished = entry.status === 'finished'
    const isRereading = entry.status === 'reading' && entry.re_read_count > 0
    const displayPage = isFinished && totalPages ? totalPages : entry.current_page
    const percent = isFinished
      ? 100
      : totalPages && totalPages > 0
        ? Math.min(100, Math.round((entry.current_page / totalPages) * 100))
        : null
    const quickPageValue = quickPages[entry.id] ?? String(entry.current_page)

    return {
      totalPages,
      isFinished,
      isRereading,
      displayPage,
      percent,
      quickPageValue,
    }
  }

  function renderActions(entry: LibraryEntry, isFinished: boolean) {
    return (
      <div className="card-actions">
        <div className="card-actions-left">
          <button
            type="button"
            className="card-link-button"
            onClick={() => onSelectEntry(entry)}
          >
            {t('common.details')}
          </button>
          {isFinished && (
            <button
              type="button"
              className="card-link-button"
              disabled={rereadingId === entry.id}
              onClick={() => handleStartReread(entry)}
            >
              {rereadingId === entry.id ? '...' : t('common.rereadAction')}
            </button>
          )}
        </div>

        {confirmingId === entry.id ? (
          <span className="confirm-remove">
            <span>{t('common.removeConfirm')}</span>
            <button
              type="button"
              className="danger-link-button"
              disabled={removingId === entry.id}
              onClick={() => handleConfirmRemove(entry)}
            >
              {removingId === entry.id ? '...' : t('common.yes')}
            </button>
            <button
              type="button"
              className="muted-link-button"
              onClick={() => setConfirmingId(null)}
            >
              {t('common.no')}
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="muted-link-button"
            onClick={() => setConfirmingId(entry.id)}
          >
            {t('common.remove')}
          </button>
        )}
      </div>
    )
  }

  return (
    <div ref={topRef}>
      <div className="subsection-title collection-title">
        <h3>{t('library.myReads')}</h3>
        <span>
          {libraryTotal
            ? t('library.filteredCount', {
                shown: filteredTotal,
                total: libraryTotal,
              })
            : t('library.emptySubtitle')}
        </span>
      </div>

      {libraryTotal > 0 && (
        <div className="library-toolbar">
          <div className="filter-pills" role="tablist" aria-label={t('library.filterAria')}>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'all'}
              className={`filter-pill ${statusFilter === 'all' ? 'active' : ''}`}
              onClick={() => handleFilterSelect('all')}
            >
              {t('library.filterAll')} <span>{libraryTotal}</span>
            </button>
            {orderedStatuses.map((status) => (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={statusFilter === status}
                className={`filter-pill ${statusFilter === status ? 'active' : ''}`}
                onClick={() => handleFilterSelect(status)}
              >
                <i className={`dot dot-${status}`} />
                {getStatusLabel(status)} <span>{counts[status]}</span>
              </button>
            ))}
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'rereads'}
              className={`filter-pill ${statusFilter === 'rereads' ? 'active' : ''}`}
              onClick={() => handleFilterSelect('rereads')}
            >
              <i className="dot dot-reread" />
              {t('library.filterRereads')} <span>{rereadCount}</span>
            </button>
          </div>

          <div className="library-controls-right">
            <input
              type="search"
              className="library-filter-input"
              value={libraryQuery}
              onChange={(event) => handleQueryChange(event.target.value)}
              placeholder={t('library.filterInputPlaceholder')}
              aria-label={t('library.filterInputAria')}
            />
            <select
              className="library-sort-select"
              value={sortBy}
              onChange={(event) => handleSortChange(event.target.value as LibrarySort)}
              aria-label={t('library.sortAria')}
            >
              <option value="recent">{t('library.sortRecent')}</option>
              <option value="title">{t('library.sortTitle')}</option>
              <option value="author">{t('library.sortAuthor')}</option>
              <option value="progress">{t('library.sortProgress')}</option>
              <option value="rating">{t('library.sortRating')}</option>
              <option value="year">{t('library.sortYear')}</option>
            </select>
            <div className="view-toggle" role="group" aria-label={t('library.viewModeAria')}>
              <button
                type="button"
                className={`view-toggle-button ${viewMode === 'grid' ? 'active' : ''}`}
                aria-pressed={viewMode === 'grid'}
                onClick={() => handleViewModeChange('grid')}
              >
                <span aria-hidden="true">⊞</span>
                <span>{t('library.viewGrid')}</span>
              </button>
              <button
                type="button"
                className={`view-toggle-button ${viewMode === 'compact' ? 'active' : ''}`}
                aria-pressed={viewMode === 'compact'}
                onClick={() => handleViewModeChange('compact')}
              >
                <span aria-hidden="true">☰</span>
                <span>{t('library.viewCompact')}</span>
              </button>
            </div>
            {onOpenImportCsv && (
              <button
                type="button"
                className="text-button"
                onClick={onOpenImportCsv}
                title={t('library.importCsvTitle')}
              >
                {t('library.importCsv')}
              </button>
            )}
            <button
              type="button"
              className="text-button"
              onClick={onExportCsv}
              title={t('library.exportCsvTitle')}
            >
              {t('library.exportCsv')}
            </button>
          </div>
        </div>
      )}

      {libraryTotal > 0 && (shelves.length > 0 || onCreateShelf) && (
        <div className="shelves-bar">
          <div className="shelves-bar-row">
            <span className="shelves-bar-label">{t('shelves.label')}</span>
            {shelves.length > 0 && (
              <button
                type="button"
                className={`shelf-pill ${selectedShelfId === null ? 'active' : ''}`}
                onClick={() => handleShelfFilterSelect(null)}
              >
                {t('shelves.all')}
              </button>
            )}
            {shelves.map((shelf) => {
              const isSelected = selectedShelfId === shelf.id
              return (
                <div
                  key={shelf.id}
                  className={`shelf-pill-group ${isSelected ? 'active' : ''}`}
                >
                  <button
                    type="button"
                    className={`shelf-pill ${isSelected ? 'active' : ''}`}
                    onClick={() =>
                      handleShelfFilterSelect(isSelected ? null : shelf.id)
                    }
                  >
                    <i
                      className="shelf-dot"
                      style={{ backgroundColor: shelf.color }}
                      aria-hidden="true"
                    />
                    <span>{shelf.name}</span>{' '}
                    <span className="shelf-pill-count">
                      {getShelfBookCount(shelf)}
                    </span>
                  </button>
                  {onDeleteShelf && (
                    <button
                      type="button"
                      className="shelf-delete-button"
                      disabled={deletingShelfId === shelf.id}
                      aria-label={t('shelves.deleteAria', { name: shelf.name })}
                      onClick={() => handleDeleteShelfClick(shelf)}
                    >
                      ×
                    </button>
                  )}
                </div>
              )
            })}
            {onCreateShelf && (
              <button
                type="button"
                className="shelf-new-trigger"
                onClick={() => setCreatingShelf((current) => !current)}
              >
                {creatingShelf ? t('common.cancel') : t('shelves.newButton')}
              </button>
            )}
          </div>

          {creatingShelf && onCreateShelf && (
            <form className="shelf-creator-form" onSubmit={handleCreateShelfSubmit}>
              <input
                type="text"
                maxLength={50}
                value={newShelfName}
                onChange={(event) => setNewShelfName(event.target.value)}
                placeholder={t('shelves.namePlaceholder')}
                aria-label={t('shelves.nameAria')}
                required
              />
              <div
                className="color-swatch-row"
                role="group"
                aria-label={t('shelves.colorAria')}
              >
                {SHELF_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`color-swatch ${newShelfColor === color ? 'active' : ''}`}
                    style={{ backgroundColor: color }}
                    aria-label={color}
                    aria-pressed={newShelfColor === color}
                    onClick={() => setNewShelfColor(color)}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="primary-button shelf-create-submit"
                disabled={savingShelf || !newShelfName.trim()}
              >
                {savingShelf ? t('common.saving') : t('shelves.create')}
              </button>
            </form>
          )}
        </div>
      )}

      {libraryTotal === 0 ? (
        <div className="empty-library">
          <div className="empty-icon">✳</div>
          <h3>{t('library.emptyTitle')}</h3>
          <p>{t('library.emptyBody')}</p>
          {onOpenImportCsv && (
            <button
              type="button"
              className="text-button empty-reset-button"
              onClick={onOpenImportCsv}
            >
              {t('library.importCsv')}
            </button>
          )}
        </div>
      ) : filteredTotal === 0 ? (
        <div className="empty-library">
          <h3>{t('library.noMatchTitle')}</h3>
          <p>{t('library.noMatchBody')}</p>
          <button
            type="button"
            className="text-button empty-reset-button"
            onClick={() => {
              handleFilterSelect('all')
              handleShelfFilterSelect(null)
              handleQueryChange('')
            }}
          >
            {t('library.resetFilter')}
          </button>
        </div>
      ) : viewMode === 'compact' ? (
        <div className={`library-compact-list ${loading ? 'library-page-loading' : ''}`}>
          {paginatedLibrary.map((entry) => {
            const {
              totalPages,
              isFinished,
              isRereading,
              displayPage,
              percent,
              quickPageValue,
            } = renderEntryMeta(entry)

            return (
              <article className="compact-book-row" key={entry.id}>
                <button
                  type="button"
                  className="cover-trigger"
                  onClick={() => onSelectEntry(entry)}
                  aria-label={t('library.viewDetailsAria', { title: entry.book.title })}
                >
                  <BookCover book={entry.book} />
                </button>

                <div className="compact-book-main">
                  <div className="compact-book-headline">
                    <button
                      type="button"
                      className="title-trigger compact-title-trigger"
                      onClick={() => onSelectEntry(entry)}
                    >
                      <h4>{entry.book.title}</h4>
                    </button>
                    <span
                      className={`status-pill ${isRereading ? 'status-rereading' : `status-${entry.status}`}`}
                    >
                      {isRereading ? t('status.rereading') : getStatusLabel(entry.status)}
                    </span>
                    {entry.user_rating !== null ? (
                      <span className="card-rating" title={t('library.yourRatingTitle')}>
                        ★ {entry.user_rating}
                      </span>
                    ) : entry.book.average_rating !== null ? (
                      <span
                        className="card-rating card-rating-avg"
                        title={t('library.avgRatingTitle')}
                      >
                        ★ {entry.book.average_rating.toFixed(1)}
                      </span>
                    ) : null}
                    {entry.re_read_count > 0 && (
                      <span className="reread-badge" title={t('library.rereadsTitle')}>
                        ↻ {entry.re_read_count}
                      </span>
                    )}
                  </div>

                  <p className="compact-book-author">
                    {entry.book.author_names.join(', ') || t('common.unknownAuthor')}
                    {entry.book.publication_year ? ` · ${entry.book.publication_year}` : ''}
                  </p>

                  {(entry.shelves ?? []).length > 0 && (
                    <div className="book-shelf-tags">
                      {(entry.shelves ?? []).map((tag) => (
                        <span
                          key={tag.id}
                          className="book-shelf-tag"
                          style={{ borderColor: tag.color }}
                        >
                          <i
                            className="shelf-dot"
                            style={{ backgroundColor: tag.color }}
                            aria-hidden="true"
                          />
                          {tag.name}
                        </span>
                      ))}
                    </div>
                  )}

                  {totalPages === null && (
                    <button
                      type="button"
                      className="missing-pages-hint"
                      onClick={() => onSelectEntry(entry)}
                    >
                      {t('library.missingPagesHint')}
                    </button>
                  )}
                </div>

                <div className="compact-book-progress">
                  {(isFinished || totalPages || entry.current_page > 0) && (
                    <div className="progress-block">
                      <div className="progress-meta">
                        <span>
                          {totalPages
                            ? `${displayPage} / ${t('common.pagesShort', { count: totalPages })}`
                            : isFinished
                              ? t('common.completed')
                              : t('common.pageNumber', { page: entry.current_page })}
                        </span>
                        {percent !== null && <span>{percent}%</span>}
                      </div>
                      {percent !== null && (
                        <div className="progress-track" aria-hidden="true">
                          <div className="progress-fill" style={{ width: `${percent}%` }} />
                        </div>
                      )}
                    </div>
                  )}

                  {entry.status === 'reading' && totalPages !== null && (
                    <form
                      className="quick-progress-form compact-quick-form"
                      onSubmit={(event) => handleQuickProgressSubmit(event, entry)}
                    >
                      <input
                        type="number"
                        className="quick-progress-input"
                        min={0}
                        max={totalPages}
                        value={quickPageValue}
                        aria-label={t('library.quickPageAria', { title: entry.book.title })}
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
                  )}
                </div>

                <div className="compact-book-controls">
                  <label className="status-control compact-status-control">
                    <span className="sr-only">{t('library.readingStatusLabel')}</span>
                    <select
                      value={entry.status}
                      onChange={(event) =>
                        onUpdateStatus(entry, event.target.value as ReadingStatus)
                      }
                    >
                      {orderedStatuses.map((status) => (
                        <option value={status} key={status}>
                          {getStatusLabel(status)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {renderActions(entry, isFinished)}
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className={`row g-3 ${loading ? 'library-page-loading' : ''}`}>
          {paginatedLibrary.map((entry) => {
            const {
              totalPages,
              isFinished,
              isRereading,
              displayPage,
              percent,
              quickPageValue,
            } = renderEntryMeta(entry)

            return (
              <article className="col-12 col-md-6 col-xl-4" key={entry.id}>
                <div className="book-card h-100">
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
                        className={`status-pill ${isRereading ? 'status-rereading' : `status-${entry.status}`}`}
                      >
                        {isRereading ? t('status.rereading') : getStatusLabel(entry.status)}
                      </span>
                      <div className="card-badges-right">
                        {entry.user_rating !== null ? (
                          <span className="card-rating" title={t('library.yourRatingTitle')}>
                            ★ {entry.user_rating}
                          </span>
                        ) : entry.book.average_rating !== null ? (
                          <span
                            className="card-rating card-rating-avg"
                            title={t('library.avgRatingTitle')}
                          >
                            ★ {entry.book.average_rating.toFixed(1)}
                          </span>
                        ) : null}
                        {entry.re_read_count > 0 && (
                          <span className="reread-badge" title={t('library.rereadsTitle')}>
                            ↻ {entry.re_read_count}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="title-trigger"
                      onClick={() => onSelectEntry(entry)}
                    >
                      <h4>{entry.book.title}</h4>
                    </button>
                    <p>{entry.book.author_names.join(', ') || t('common.unknownAuthor')}</p>

                    {(entry.shelves ?? []).length > 0 && (
                      <div className="book-shelf-tags">
                        {(entry.shelves ?? []).map((tag) => (
                          <span
                            key={tag.id}
                            className="book-shelf-tag"
                            style={{ borderColor: tag.color }}
                          >
                            <i
                              className="shelf-dot"
                              style={{ backgroundColor: tag.color }}
                              aria-hidden="true"
                            />
                            {tag.name}
                          </span>
                        ))}
                      </div>
                    )}

                    {(isFinished || totalPages || entry.current_page > 0) && (
                      <div className="progress-block">
                        <div className="progress-meta">
                          <span>
                            {totalPages
                              ? `${displayPage} / ${t('common.pagesShort', { count: totalPages })}`
                              : isFinished
                                ? t('common.completed')
                                : t('common.pageNumber', { page: entry.current_page })}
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
                    )}

                    {entry.status === 'reading' && totalPages !== null && (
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
                          aria-label={t('library.quickPageAria', { title: entry.book.title })}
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
                    )}

                    {totalPages === null && (
                      <button
                        type="button"
                        className="missing-pages-hint"
                        onClick={() => onSelectEntry(entry)}
                      >
                        {t('library.missingPagesHint')}
                      </button>
                    )}

                    {(entry.start_date || entry.finish_date) && (
                      <div className="card-dates">
                        {entry.start_date && (
                          <span>{t('library.startDate', { date: entry.start_date })}</span>
                        )}
                        {entry.finish_date && (
                          <span>{t('library.finishDate', { date: entry.finish_date })}</span>
                        )}
                      </div>
                    )}

                    <label className="status-control">
                      <span className="sr-only">{t('library.readingStatusLabel')}</span>
                      <select
                        value={entry.status}
                        onChange={(event) =>
                          onUpdateStatus(entry, event.target.value as ReadingStatus)
                        }
                      >
                        {orderedStatuses.map((status) => (
                          <option value={status} key={status}>
                            {getStatusLabel(status)}
                          </option>
                        ))}
                      </select>
                    </label>

                    {renderActions(entry, isFinished)}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {totalPagesCount > 1 && (
        <nav className="library-pagination" aria-label={t('pagination.aria')}>
          <span className="pagination-summary">
            {t('pagination.showing', {
              start: showingStart,
              end: showingEnd,
              total: filteredTotal,
            })}
          </span>
          <div className="pagination-controls">
            <button
              type="button"
              className="pagination-button"
              disabled={currentPage <= 1}
              onClick={() => handlePageChange(currentPage - 1)}
            >
              {t('pagination.previous')}
            </button>
            <div className="pagination-pages">
              {pageItems.map((item) =>
                typeof item === 'number' ? (
                  <button
                    key={item}
                    type="button"
                    className={`pagination-page ${item === currentPage ? 'active' : ''}`}
                    aria-label={t('pagination.pageAria', { page: item })}
                    aria-current={item === currentPage ? 'page' : undefined}
                    onClick={() => handlePageChange(item)}
                  >
                    {item}
                  </button>
                ) : (
                  <span key={item} className="pagination-ellipsis" aria-hidden="true">
                    …
                  </span>
                ),
              )}
            </div>
            <button
              type="button"
              className="pagination-button"
              disabled={currentPage >= totalPagesCount}
              onClick={() => handlePageChange(currentPage + 1)}
            >
              {t('pagination.next')}
            </button>
          </div>
        </nav>
      )}
    </div>
  )
}

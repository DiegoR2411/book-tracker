import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { getCurrentUser, loginUser, logoutSession, registerUser } from './api/auth'
import {
  ACCESS_TOKEN_STORAGE_KEY,
  REFRESH_TOKEN_STORAGE_KEY,
  checkApiHealth,
  setSessionHandlers,
} from './api/client'
import { getCommunityOverview } from './api/community'
import {
  addLibraryBook,
  listLibraryEntries,
  listLibraryPage,
  removeLibraryEntry,
  searchCatalogBooks,
  startLibraryReread,
  updateLibraryProgress,
  updateLibraryStatus,
} from './api/library'
import { getRecommendations } from './api/recommendations'
import { createShelf, deleteShelf, listShelves } from './api/shelves'
import { AddBookStatusModal } from './components/AddBookStatusModal'
import { AuthCard } from './components/AuthCard'
import { BookDetailModal } from './components/BookDetailModal'
import { BookPreviewModal } from './components/BookPreviewModal'
import { CommunitySection } from './components/CommunitySection'
import { Header } from './components/Header'
import { HomeSection } from './components/HomeSection'
import { ImportCsvModal } from './components/ImportCsvModal'
import { LibraryGrid } from './components/LibraryGrid'
import { ProfileModal } from './components/ProfileModal'
import type { ProfileTarget } from './components/ProfileModal'
import { RecommendationsSection } from './components/RecommendationsSection'
import { RereadingSection } from './components/RereadingSection'
import { SearchResults } from './components/SearchResults'
import { useI18n } from './i18n/useI18n'
import type { TranslationKey } from './i18n/translations'
import type {
  ApiStatus,
  AppPage,
  AuthMode,
  CommunityOverview,
  LibraryCounts,
  LibraryEntry,
  LibrarySort,
  LibraryViewMode,
  OpenLibraryBook,
  ReadingStatus,
  RecommendationItem,
  Shelf,
  StatusFilter,
  Theme,
  UserProfile,
  WorkspaceTab,
} from './types/api'
import { downloadLibraryCsv } from './utils/exportCsv'
import './App.css'

const GENRE_OPTIONS: Array<{ value: string; labelKey: TranslationKey }> = [
  { value: 'fantasy', labelKey: 'genre.fantasy' },
  { value: 'science fiction', labelKey: 'genre.scienceFiction' },
  { value: 'mystery', labelKey: 'genre.mystery' },
  { value: 'romance', labelKey: 'genre.romance' },
  { value: 'horror', labelKey: 'genre.horror' },
  { value: 'thriller', labelKey: 'genre.thriller' },
  { value: 'history', labelKey: 'genre.history' },
  { value: 'philosophy', labelKey: 'genre.philosophy' },
  { value: 'classics', labelKey: 'genre.classics' },
  { value: 'biography', labelKey: 'genre.biography' },
]

const EMPTY_LIBRARY_COUNTS: LibraryCounts = {
  total: 0,
  want_to_read: 0,
  reading: 0,
  finished: 0,
  on_hold: 0,
  dropped: 0,
  rereads: 0,
  total_pages_read: 0,
  finished_this_year: 0,
}

const VIEW_MODE_STORAGE_KEY = 'book-tracker-view-mode'

function readResetTokenFromUrl(): string {
  const params = new URLSearchParams(window.location.search)
  return params.get('reset_token')?.trim() ?? ''
}

function App() {
  const { locale, t, getStatusLabel } = useI18n()
  const [initialResetToken] = useState(() => readResetTokenFromUrl())
  const [token, setToken] = useState(() =>
    localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY),
  )
  const [theme, setTheme] = useState<Theme>(() =>
    localStorage.getItem('book-tracker-theme') === 'dark' ? 'dark' : 'light',
  )
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking')
  const [user, setUser] = useState<UserProfile | null>(null)
  const [authMode, setAuthMode] = useState<AuthMode>(() =>
    readResetTokenFromUrl() ? 'reset' : 'login',
  )
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [query, setQuery] = useState('')
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null)
  const [results, setResults] = useState<OpenLibraryBook[]>([])
  const [libraryPageItems, setLibraryPageItems] = useState<LibraryEntry[]>([])
  const [libraryFilteredTotal, setLibraryFilteredTotal] = useState(0)
  const [libraryCounts, setLibraryCounts] = useState<LibraryCounts>(EMPTY_LIBRARY_COUNTS)
  const [ownedOpenLibraryIds, setOwnedOpenLibraryIds] = useState<Record<string, number>>({})
  const [homeEntries, setHomeEntries] = useState<LibraryEntry[]>([])
  const [rereadEntries, setRereadEntries] = useState<LibraryEntry[]>([])
  const [libraryPage, setLibraryPage] = useState(1)
  const [libraryViewMode, setLibraryViewMode] = useState<LibraryViewMode>(() =>
    localStorage.getItem(VIEW_MODE_STORAGE_KEY) === 'compact' ? 'compact' : 'grid',
  )
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [libraryRevision, setLibraryRevision] = useState(0)
  const [shelves, setShelves] = useState<Shelf[]>([])
  const [selectedShelfId, setSelectedShelfId] = useState<number | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [libraryQuery, setLibraryQuery] = useState('')
  const [debouncedLibraryQuery, setDebouncedLibraryQuery] = useState('')
  const [sortBy, setSortBy] = useState<LibrarySort>('recent')
  const [activePage, setActivePage] = useState<AppPage>('community')
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('home')
  const [selectedEntryId, setSelectedEntryId] = useState<number | null>(null)
  const [previewBook, setPreviewBook] = useState<OpenLibraryBook | null>(null)
  const [pendingAddBook, setPendingAddBook] = useState<OpenLibraryBook | null>(null)
  const [importingCsv, setImportingCsv] = useState(false)
  const [profileTarget, setProfileTarget] = useState<ProfileTarget | null>(null)
  const [recommendations, setRecommendations] = useState<RecommendationItem[]>([])
  const [recommendationsBasedOn, setRecommendationsBasedOn] = useState<string[]>([])
  const [recommendationsLoading, setRecommendationsLoading] = useState(() =>
    Boolean(localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)),
  )
  const [recommendationsError, setRecommendationsError] = useState('')
  const [communityOverview, setCommunityOverview] = useState<CommunityOverview | null>(
    null,
  )
  const [communityLoading, setCommunityLoading] = useState(() =>
    Boolean(localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)),
  )
  const [communityError, setCommunityError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('book-tracker-theme', theme)
  }, [theme])

  useEffect(() => {
    let active = true
    let retryTimer: number | undefined
    let attempts = 0
    const MAX_WAKE_ATTEMPTS = 15

    async function probeHealth() {
      const controller = new AbortController()
      const timeoutId = window.setTimeout(() => controller.abort(), 6000)
      try {
        const healthy = await checkApiHealth(controller.signal)
        if (!active) return
        if (healthy) {
          setApiStatus('online')
          return
        }
      } catch {
        // Free-tier backends may cold-start; retry before marking offline.
      } finally {
        window.clearTimeout(timeoutId)
      }

      if (!active) return
      attempts += 1
      if (attempts >= MAX_WAKE_ATTEMPTS) {
        setApiStatus('offline')
        return
      }
      setApiStatus('checking')
      retryTimer = window.setTimeout(() => {
        void probeHealth()
      }, 4000)
    }

    void probeHealth()

    return () => {
      active = false
      if (retryTimer !== undefined) window.clearTimeout(retryTimer)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedLibraryQuery(libraryQuery)
    }, 220)
    return () => window.clearTimeout(timer)
  }, [libraryQuery])

  useEffect(() => {
    setSessionHandlers({
      onRefreshed: (nextAccessToken) => setToken(nextAccessToken),
      onExpired: () => {
        setUser(null)
        setLibraryPageItems([])
        setLibraryFilteredTotal(0)
        setLibraryCounts(EMPTY_LIBRARY_COUNTS)
        setOwnedOpenLibraryIds({})
        setHomeEntries([])
        setRereadEntries([])
        setShelves([])
        setToken(null)
      },
    })
    return () => setSessionHandlers({})
  }, [])

  useEffect(() => {
    if (!token) return

    let active = true
    Promise.all([getCurrentUser(token), listShelves(token)])
      .then(([profile, userShelves]) => {
        if (!active) return
        setUser(profile)
        setShelves(userShelves)
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(cause instanceof Error ? cause.message : t('feedback.loadAccountError'))
        localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY)
        localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY)
        setUser(null)
        setLibraryPageItems([])
        setLibraryFilteredTotal(0)
        setLibraryCounts(EMPTY_LIBRARY_COUNTS)
        setOwnedOpenLibraryIds({})
        setHomeEntries([])
        setRereadEntries([])
        setShelves([])
        setToken(null)
      })

    getRecommendations(token, 6)
      .then((response) => {
        if (!active) return
        setRecommendations(response.recommendations)
        setRecommendationsBasedOn(response.based_on)
        setRecommendationsError('')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setRecommendationsError(
          cause instanceof Error ? cause.message : t('feedback.recommendationsError'),
        )
      })
      .finally(() => {
        if (active) setRecommendationsLoading(false)
      })

    getCommunityOverview(token, 6)
      .then((overview) => {
        if (!active) return
        setCommunityOverview(overview)
        setCommunityError('')
      })
      .catch((cause: unknown) => {
        if (!active) return
        setCommunityError(
          cause instanceof Error ? cause.message : t('community.loadError'),
        )
      })
      .finally(() => {
        if (active) setCommunityLoading(false)
      })

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    if (!token) return

    let active = true
    const pageSize = libraryViewMode === 'compact' ? 20 : 12
    const offset = (libraryPage - 1) * pageSize

    listLibraryPage(token, {
      status:
        statusFilter !== 'all' && statusFilter !== 'rereads'
          ? statusFilter
          : undefined,
      re_read: statusFilter === 'rereads' ? true : undefined,
      shelf_id: selectedShelfId,
      q: debouncedLibraryQuery,
      sort: sortBy,
      limit: pageSize,
      offset,
    })
      .then((pageResponse) => {
        if (!active) return
        setLibraryPageItems(pageResponse.items)
        setLibraryFilteredTotal(pageResponse.total)
        setLibraryCounts(pageResponse.counts)
        setOwnedOpenLibraryIds(pageResponse.owned_open_library_ids)
        const maxPages = Math.max(1, Math.ceil(pageResponse.total / pageSize))
        if (libraryPage > maxPages) {
          setLibraryPage(maxPages)
        }
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(cause instanceof Error ? cause.message : t('feedback.loadAccountError'))
      })
      .finally(() => {
        if (active) setLibraryLoading(false)
      })

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    token,
    statusFilter,
    selectedShelfId,
    debouncedLibraryQuery,
    sortBy,
    libraryPage,
    libraryViewMode,
    libraryRevision,
  ])

  useEffect(() => {
    if (!token) return

    let active = true
    Promise.all([
      listLibraryEntries(token, { status: 'reading', limit: 20 }),
      listLibraryEntries(token, { status: 'want_to_read', limit: 4 }),
      listLibraryEntries(token, { re_read: true, limit: 50 }),
    ])
      .then(([reading, upNext, rereads]) => {
        if (!active) return
        setHomeEntries([...reading, ...upNext])
        setRereadEntries(rereads)
      })
      .catch(() => undefined)

    return () => {
      active = false
    }
  }, [token, libraryRevision])

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (authMode === 'register') {
        await registerUser({ username, email, password })
      }
      const session = await loginUser({ email, password })
      localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, session.access_token)
      if (session.refresh_token) {
        localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, session.refresh_token)
      }
      setRecommendationsLoading(true)
      setCommunityLoading(true)
      setToken(session.access_token)
      setPassword('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.loginError'))
    } finally {
      setBusy(false)
    }
  }

  async function runCatalogSearch(nextQuery: string, nextGenre: string | null) {
    if (!token) return
    if (nextQuery.trim().length < 2 && !nextGenre) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await searchCatalogBooks(nextQuery, token, nextGenre)
      setResults(response.results)
      if (response.results.length === 0) {
        setNotice(t('feedback.searchEmpty'))
      } else if (activePage === 'library') {
        setActiveTab('discover')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.searchError'))
    } finally {
      setBusy(false)
    }
  }

  async function searchBooks(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await runCatalogSearch(query, selectedGenre)
  }

  async function handleGenreClick(genreValue: string) {
    if (selectedGenre === genreValue) {
      setSelectedGenre(null)
      if (query.trim().length < 2) {
        setResults([])
      } else {
        await runCatalogSearch(query, null)
      }
      return
    }
    setSelectedGenre(genreValue)
    await runCatalogSearch(query, genreValue)
  }

  function triggerLibraryRefresh() {
    setLibraryLoading(true)
    setLibraryRevision((current) => current + 1)
    if (token) {
      void listShelves(token)
        .then(setShelves)
        .catch(() => undefined)
    }
  }

  async function addBook(
    book: OpenLibraryBook,
    status: ReadingStatus = 'want_to_read',
    totalPages?: number | null,
  ) {
    if (!token) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await addLibraryBook(book.open_library_id, token, status, totalPages)
      triggerLibraryRefresh()
      setPendingAddBook(null)
      setNotice(
        t('feedback.bookAdded', {
          title: book.title,
          status: getStatusLabel(status).toLowerCase(),
        }),
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.bookAddError'))
    } finally {
      setBusy(false)
    }
  }

  async function updateStatus(entry: LibraryEntry, status: ReadingStatus) {
    if (!token) return
    setError('')
    try {
      await updateLibraryStatus(entry.id, status, token)
      triggerLibraryRefresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.statusError'))
    }
  }

  async function handleQuickProgress(entry: LibraryEntry, currentPage: number) {
    if (!token) return
    setError('')
    setNotice('')
    try {
      const updated = await updateLibraryProgress(entry.id, currentPage, token)
      triggerLibraryRefresh()
      setNotice(
        t('feedback.progressUpdated', {
          title: entry.book.title,
          page: updated.current_page,
        }),
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.progressError'))
    }
  }

  async function handleStartReread(entry: LibraryEntry) {
    if (!token) return
    setError('')
    setNotice('')
    try {
      const updated = await startLibraryReread(entry.id, token)
      triggerLibraryRefresh()
      setNotice(
        t('feedback.rereadStarted', {
          cycle: updated.re_read_count + 1,
          title: entry.book.title,
        }),
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.rereadError'))
    }
  }

  async function handleExportCsv() {
    if (!token) return
    setError('')
    try {
      const allEntries = await listLibraryEntries(token)
      downloadLibraryCsv(allEntries)
      setNotice(t('feedback.csvExported'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.loadAccountError'))
    }
  }

  async function handleCreateShelf(name: string, color: string): Promise<Shelf | null> {
    if (!token) return null
    setError('')
    setNotice('')
    try {
      const created = await createShelf({ name, color }, token)
      setShelves((current) =>
        [...current, created].sort((a, b) => a.name.localeCompare(b.name, locale)),
      )
      setNotice(t('shelves.created', { name: created.name }))
      return created
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('shelves.createError'))
      return null
    }
  }

  async function handleDeleteShelf(shelf: Shelf) {
    if (!token) return
    setError('')
    setNotice('')
    try {
      await deleteShelf(shelf.id, token)
      setShelves((current) => current.filter((item) => item.id !== shelf.id))
      setSelectedShelfId((current) => (current === shelf.id ? null : current))
      triggerLibraryRefresh()
      setNotice(t('shelves.deleted', { name: shelf.name }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('shelves.deleteError'))
    }
  }

  async function removeBook(entry: LibraryEntry) {
    if (!token) return
    setError('')
    setNotice('')
    try {
      await removeLibraryEntry(entry.id, token)
      setSelectedEntryId((current) => (current === entry.id ? null : current))
      triggerLibraryRefresh()
      setNotice(t('feedback.bookRemoved', { title: entry.book.title }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('feedback.bookRemoveError'))
    }
  }

  function handleEntryUpdated(_updated: LibraryEntry) {
    triggerLibraryRefresh()
  }

  function handleEntryRemovedFromModal(_entryId: number, title: string) {
    setSelectedEntryId(null)
    triggerLibraryRefresh()
    setNotice(t('feedback.bookRemoved', { title }))
  }

  async function refreshRecommendations() {
    if (!token) return
    setRecommendationsLoading(true)
    setRecommendationsError('')
    try {
      const response = await getRecommendations(token, 6)
      setRecommendations(response.recommendations)
      setRecommendationsBasedOn(response.based_on)
    } catch (cause) {
      setRecommendationsError(
        cause instanceof Error ? cause.message : t('feedback.recommendationsError'),
      )
    } finally {
      setRecommendationsLoading(false)
    }
  }

  async function refreshCommunity() {
    if (!token) return
    setCommunityLoading(true)
    setCommunityError('')
    try {
      const overview = await getCommunityOverview(token, 6)
      setCommunityOverview(overview)
    } catch (cause) {
      setCommunityError(
        cause instanceof Error ? cause.message : t('community.loadError'),
      )
    } finally {
      setCommunityLoading(false)
    }
  }

  function signOut() {
    const storedRefresh = localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)
    if (storedRefresh) {
      void logoutSession(storedRefresh).catch(() => undefined)
    }
    localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY)
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY)
    setUser(null)
    setLibraryPageItems([])
    setLibraryFilteredTotal(0)
    setLibraryCounts(EMPTY_LIBRARY_COUNTS)
    setOwnedOpenLibraryIds({})
    setHomeEntries([])
    setRereadEntries([])
    setLibraryPage(1)
    setShelves([])
    setSelectedShelfId(null)
    setToken(null)
    setSelectedGenre(null)
    setResults([])
    setRecommendations([])
    setRecommendationsBasedOn([])
    setRecommendationsLoading(false)
    setRecommendationsError('')
    setCommunityOverview(null)
    setCommunityLoading(false)
    setCommunityError('')
    setSelectedEntryId(null)
    setPreviewBook(null)
    setPendingAddBook(null)
    setImportingCsv(false)
    setProfileTarget(null)
    setStatusFilter('all')
    setLibraryQuery('')
    setDebouncedLibraryQuery('')
    setSortBy('recent')
    setActivePage('community')
    setActiveTab('home')
    setError('')
    setNotice('')
  }

  const counts: Record<ReadingStatus, number> = {
    want_to_read: libraryCounts.want_to_read,
    reading: libraryCounts.reading,
    finished: libraryCounts.finished,
    dropped: libraryCounts.dropped,
    on_hold: libraryCounts.on_hold,
  }
  const totalPagesRead = libraryCounts.total_pages_read

  const entryIdByOpenLibraryId = new Map<string, number>(
    Object.entries(ownedOpenLibraryIds),
  )
  const existingOpenLibraryIds = new Set(entryIdByOpenLibraryId.keys())

  function clearCatalogSearch() {
    setQuery('')
    setSelectedGenre(null)
    setResults([])
    setNotice('')
  }

  function renderCatalogSearch() {
    const canSubmit = query.trim().length >= 2 || selectedGenre !== null
    const hasActiveSearch =
      query.length > 0 || selectedGenre !== null || results.length > 0

    return (
      <div className="catalog-search-block">
        <form className="search-bar row g-2 align-items-center mx-0" onSubmit={searchBooks}>
          <span className="search-icon col-auto" aria-hidden="true">⌕</span>
          <div className="col search-input-wrap">
            <input
              value={query}
              onChange={(event) => {
                const nextValue = event.target.value
                setQuery(nextValue)
                if (!nextValue.trim() && selectedGenre === null) {
                  setResults([])
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && hasActiveSearch) {
                  event.preventDefault()
                  clearCatalogSearch()
                }
              }}
              maxLength={100}
              placeholder={t('library.searchPlaceholder')}
              aria-label={t('library.searchAria')}
            />
            {hasActiveSearch && (
              <button
                type="button"
                className="search-clear-button"
                onClick={clearCatalogSearch}
                aria-label={t('library.clearSearchAria')}
                title={t('library.clearSearchAria')}
              >
                ×
              </button>
            )}
          </div>
          <button
            className="primary-button col-12 col-sm-auto"
            disabled={busy || !canSubmit}
          >
            {busy ? t('library.searching') : t('library.exploreBooks')}{' '}
            <span aria-hidden="true">→</span>
          </button>
        </form>
        <div className="genre-chips-bar" role="group" aria-label={t('library.genresAria')}>
          <span className="shelves-bar-label">{t('library.genresLabel')}</span>
          {GENRE_OPTIONS.map((option) => {
            const active = selectedGenre === option.value
            return (
              <button
                key={option.value}
                type="button"
                className={`genre-chip ${active ? 'active' : ''}`}
                aria-pressed={active}
                disabled={busy}
                onClick={() => void handleGenreClick(option.value)}
              >
                {t(option.labelKey)}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <main className="app-shell container-fluid px-3 px-md-4 px-xl-5" data-theme={theme}>
      <Header
        apiStatus={apiStatus}
        theme={theme}
        user={user}
        activePage={activePage}
        libraryCount={libraryCounts.total}
        onNavigatePage={(page) => {
          setActivePage(page)
          if (page === 'community' && token) {
            void refreshCommunity()
          }
        }}
        onToggleTheme={() => setTheme((current) => (current === 'light' ? 'dark' : 'light'))}
        onOpenProfile={() => setProfileTarget({ mode: 'me' })}
        onSignOut={signOut}
      />

      {!token && (
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">BOOK TRACKER</span>
            <h1>{t('hero.title')}</h1>
            <p>{t('hero.subtitle')}</p>
          </div>
        </section>
      )}

      {(error || notice) && (
        <div className={`feedback ${error ? 'feedback-error' : 'feedback-success'}`} role="status">
          <span>{error || notice}</span>
          <button
            onClick={() => {
              setError('')
              setNotice('')
            }}
            aria-label={t('common.closeMessage')}
          >
            ×
          </button>
        </div>
      )}

      {!token ? (
        <AuthCard
          authMode={authMode}
          username={username}
          email={email}
          password={password}
          initialResetToken={initialResetToken}
          busy={busy}
          onAuthModeChange={setAuthMode}
          onUsernameChange={setUsername}
          onEmailChange={setEmail}
          onPasswordChange={setPassword}
          onSubmit={handleAuth}
          onResetComplete={(message) => {
            setError('')
            setNotice(message)
            if (window.location.search.includes('reset_token=')) {
              window.history.replaceState({}, '', window.location.pathname)
            }
          }}
        />
      ) : activePage === 'community' ? (
        <section className="community-page">
          {renderCatalogSearch()}

          <SearchResults
            results={results}
            existingOpenLibraryIds={existingOpenLibraryIds}
            busy={busy}
            onPreviewBook={(book) => setPreviewBook(book)}
            onAddBook={(book) => setPendingAddBook(book)}
            onClear={clearCatalogSearch}
          />

          <CommunitySection
            token={token}
            overview={communityOverview}
            loading={communityLoading}
            error={communityError}
            currentUsername={user?.username ?? null}
            entryIdByOpenLibraryId={entryIdByOpenLibraryId}
            busy={busy}
            onRefresh={refreshCommunity}
            onPreviewBook={(book) => setPreviewBook(book)}
            onAddBook={(book) => setPendingAddBook(book)}
            onOpenLibraryEntry={(entryId) => setSelectedEntryId(entryId)}
            onViewUserProfile={(targetUsername) =>
              setProfileTarget({ mode: 'public', username: targetUsername })
            }
            onGoToLibrary={() => setActivePage('library')}
          />
        </section>
      ) : (
        <section className="library-section">
          <div className="section-heading">
            <div>
              <span className="section-kicker">{t('library.kicker')}</span>
              <h2>
                {t('library.heading')}
                <span className="heading-count">
                  {libraryCounts.total.toString().padStart(2, '0')}
                </span>
              </h2>
            </div>
            <div className="library-summary">
              <span>
                <i className="dot dot-reading" />{' '}
                {t('library.summaryReading', { count: counts.reading })}
              </span>
              <span>
                <i className="dot dot-finished" />{' '}
                {t('library.summaryFinished', { count: counts.finished })}
              </span>
              <span>
                <i className="dot dot-want_to_read" />{' '}
                {t('library.summaryPending', { count: counts.want_to_read })}
              </span>
              <span>
                <i className="dot dot-on_hold" />{' '}
                {t('library.summaryOnHold', { count: counts.on_hold })}
              </span>
              <span>
                <i className="dot dot-dropped" />{' '}
                {t('library.summaryDropped', { count: counts.dropped })}
              </span>
              {totalPagesRead > 0 && (
                <span className="pages-summary">
                  {t('library.summaryPagesRead', {
                    count: totalPagesRead.toLocaleString(locale),
                  })}
                </span>
              )}
            </div>
          </div>

          {renderCatalogSearch()}

          <div
            className="section-tabs"
            role="tablist"
            aria-label={t('tabs.aria')}
          >
            <button
              type="button"
              role="tab"
              id="tab-home"
              aria-selected={activeTab === 'home'}
              aria-controls="panel-home"
              className={`section-tab ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => setActiveTab('home')}
            >
              <span>{t('tabs.home')}</span>
              {counts.reading > 0 && (
                <span className="section-tab-count">{counts.reading}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              id="tab-library"
              aria-selected={activeTab === 'library'}
              aria-controls="panel-library"
              className={`section-tab ${activeTab === 'library' ? 'active' : ''}`}
              onClick={() => setActiveTab('library')}
            >
              <span>{t('tabs.library')}</span>
              <span className="section-tab-count">{libraryCounts.total}</span>
            </button>
            <button
              type="button"
              role="tab"
              id="tab-rereads"
              aria-selected={activeTab === 'rereads'}
              aria-controls="panel-rereads"
              className={`section-tab ${activeTab === 'rereads' ? 'active' : ''}`}
              onClick={() => setActiveTab('rereads')}
            >
              <span>{t('tabs.rereads')}</span>
              <span className="section-tab-count">{libraryCounts.rereads}</span>
            </button>
            <button
              type="button"
              role="tab"
              id="tab-discover"
              aria-selected={activeTab === 'discover'}
              aria-controls="panel-discover"
              className={`section-tab ${activeTab === 'discover' ? 'active' : ''}`}
              onClick={() => setActiveTab('discover')}
            >
              <span>{t('tabs.discover')}</span>
              {(results.length > 0 || recommendations.length > 0) && (
                <span className="section-tab-count">
                  {results.length > 0 ? results.length : recommendations.length}
                </span>
              )}
            </button>
          </div>

          {activeTab === 'home' && (
            <div
              id="panel-home"
              role="tabpanel"
              aria-labelledby="tab-home"
              className="section-tab-panel"
            >
              <HomeSection
                user={user}
                library={homeEntries}
                totalLibraryCount={libraryCounts.total}
                finishedThisYearCount={libraryCounts.finished_this_year}
                counts={counts}
                totalPagesRead={totalPagesRead}
                rereadCount={libraryCounts.rereads}
                recommendations={recommendations}
                existingOpenLibraryIds={existingOpenLibraryIds}
                busy={busy}
                onSelectEntry={(entry) => setSelectedEntryId(entry.id)}
                onQuickProgress={handleQuickProgress}
                onUpdateStatus={updateStatus}
                onOpenProfile={() => setProfileTarget({ mode: 'me' })}
                onConfigureGoal={() => setProfileTarget({ mode: 'me', focusGoal: true })}
                onNavigateTab={setActiveTab}
                onPreviewBook={(book) => setPreviewBook(book)}
                onAddBook={(book) => setPendingAddBook(book)}
              />
            </div>
          )}

          {activeTab === 'library' && (
            <div
              id="panel-library"
              role="tabpanel"
              aria-labelledby="tab-library"
              className="section-tab-panel"
            >
              <LibraryGrid
                library={libraryPageItems}
                filteredLibrary={libraryPageItems}
                totalLibraryCount={libraryCounts.total}
                totalFilteredCount={libraryFilteredTotal}
                currentPage={libraryPage}
                onPageChange={(nextPage) => {
                  setLibraryLoading(true)
                  setLibraryPage(nextPage)
                }}
                viewMode={libraryViewMode}
                onViewModeChange={(nextMode) => {
                  setLibraryLoading(true)
                  setLibraryViewMode(nextMode)
                }}
                loading={libraryLoading}
                statusFilter={statusFilter}
                libraryQuery={libraryQuery}
                sortBy={sortBy}
                counts={counts}
                rereadCount={libraryCounts.rereads}
                shelves={shelves}
                selectedShelfId={selectedShelfId}
                onSelectShelf={(shelfId) => {
                  setLibraryLoading(true)
                  setSelectedShelfId(shelfId)
                }}
                onCreateShelf={async (name, color) => {
                  await handleCreateShelf(name, color)
                }}
                onDeleteShelf={handleDeleteShelf}
                onStatusFilterChange={(filter) => {
                  setLibraryLoading(true)
                  setStatusFilter(filter)
                }}
                onLibraryQueryChange={setLibraryQuery}
                onSortByChange={(sort) => {
                  setLibraryLoading(true)
                  setSortBy(sort)
                }}
                onUpdateStatus={updateStatus}
                onQuickProgress={handleQuickProgress}
                onStartReread={handleStartReread}
                onExportCsv={() => void handleExportCsv()}
                onOpenImportCsv={() => setImportingCsv(true)}
                onSelectEntry={(entry) => setSelectedEntryId(entry.id)}
                onRemoveEntry={removeBook}
              />
            </div>
          )}

          {activeTab === 'rereads' && (
            <div
              id="panel-rereads"
              role="tabpanel"
              aria-labelledby="tab-rereads"
              className="section-tab-panel"
            >
              <RereadingSection
                entries={rereadEntries}
                hasFinishedBooks={counts.finished > 0}
                busy={busy}
                standalone
                onSelectEntry={(entry) => setSelectedEntryId(entry.id)}
                onStartReread={handleStartReread}
              />
            </div>
          )}

          {activeTab === 'discover' && (
            <div
              id="panel-discover"
              role="tabpanel"
              aria-labelledby="tab-discover"
              className="section-tab-panel"
            >
              <SearchResults
                results={results}
                existingOpenLibraryIds={existingOpenLibraryIds}
                busy={busy}
                onPreviewBook={(book) => setPreviewBook(book)}
                onAddBook={(book) => setPendingAddBook(book)}
                onClear={clearCatalogSearch}
              />
              <RecommendationsSection
                items={recommendations}
                basedOn={recommendationsBasedOn}
                loading={recommendationsLoading}
                error={recommendationsError}
                existingOpenLibraryIds={existingOpenLibraryIds}
                busy={busy}
                flush={results.length === 0}
                onRefresh={refreshRecommendations}
                onPreviewBook={(book) => setPreviewBook(book)}
                onAddBook={(book) => setPendingAddBook(book)}
              />
            </div>
          )}
        </section>
      )}

      {pendingAddBook !== null && token && (
        <AddBookStatusModal
          book={pendingAddBook}
          busy={busy}
          onClose={() => setPendingAddBook(null)}
          onSelectStatus={addBook}
        />
      )}

      {previewBook !== null && token && (
        <BookPreviewModal
          key={previewBook.open_library_id}
          book={previewBook}
          token={token}
          inLibraryEntryId={entryIdByOpenLibraryId.get(previewBook.open_library_id) ?? null}
          busy={busy}
          onClose={() => setPreviewBook(null)}
          onAddBook={addBook}
          onOpenLibraryEntry={(entryId) => {
            setPreviewBook(null)
            setSelectedEntryId(entryId)
          }}
          onViewUserProfile={(targetUsername) => {
            setPreviewBook(null)
            setProfileTarget({ mode: 'public', username: targetUsername })
          }}
        />
      )}

      {selectedEntryId !== null && token && (
        <BookDetailModal
          key={selectedEntryId}
          entryId={selectedEntryId}
          token={token}
          currentUser={user}
          shelves={shelves}
          onCreateShelf={handleCreateShelf}
          onClose={() => setSelectedEntryId(null)}
          onEntryUpdated={handleEntryUpdated}
          onEntryRemoved={handleEntryRemovedFromModal}
          onViewUserProfile={(targetUsername) => {
            setSelectedEntryId(null)
            setProfileTarget({ mode: 'public', username: targetUsername })
          }}
        />
      )}

      {importingCsv && token && (
        <ImportCsvModal
          token={token}
          onClose={() => setImportingCsv(false)}
          onImported={async (summary) => {
            triggerLibraryRefresh()
            if (summary.imported > 0) {
              setNotice(t('import.feedbackNotice', { count: summary.imported }))
            }
          }}
        />
      )}

      {profileTarget !== null && token && (
        <ProfileModal
          key={
            profileTarget.mode === 'me'
              ? `profile:me:${profileTarget.focusGoal ? 'goal' : 'view'}`
              : `profile:public:${profileTarget.username}`
          }
          target={profileTarget}
          token={token}
          currentUser={user}
          onClose={() => setProfileTarget(null)}
          onSelectTarget={setProfileTarget}
          onProfileUpdated={setUser}
        />
      )}

      <footer className="footer">
        <a className="brand footer-brand" href="/">
          <span className="brand-mark">B</span>
          <span>BookTracker</span>
        </a>
        <span>{t('footer.tagline')}</span>
      </footer>
    </main>
  )
}

export default App

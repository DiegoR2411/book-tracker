import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

type AuthMode = 'login' | 'register'
type ReadingStatus = 'want_to_read' | 'reading' | 'finished' | 'dropped' | 'on_hold'
type ApiStatus = 'checking' | 'online' | 'offline'

interface ApiError {
  detail?: string
}

interface User {
  id: number
  username: string
  email: string
}

interface TokenResponse {
  access_token: string
  token_type: string
}

interface OpenLibraryBook {
  open_library_id: string
  title: string
  author_names: string[]
  publication_year: number | null
  cover_url: string | null
  isbn: string | null
  language: string | null
  total_pages: number | null
}

interface SearchResponse {
  results: OpenLibraryBook[]
}

interface BookResponse {
  id: number
  open_library_id: string | null
  title: string
  author_names: string[]
  publication_year: number | null
  cover_url: string | null
  total_pages: number | null
}

interface LibraryEntry {
  id: number
  status: ReadingStatus
  current_page: number
  start_date: string | null
  finish_date: string | null
  book: BookResponse
}

const statusLabels: Record<ReadingStatus, string> = {
  want_to_read: 'Pendiente',
  reading: 'Leyendo',
  finished: 'Terminado',
  dropped: 'Abandonado',
  on_hold: 'En pausa',
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers })
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ApiError
    throw new Error(body.detail ?? `La solicitud falló (${response.status})`)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('book-tracker-token'))
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking')
  const [user, setUser] = useState<User | null>(null)
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<OpenLibraryBook[]>([])
  const [library, setLibrary] = useState<LibraryEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${API_BASE_URL}/`, { signal: controller.signal })
      .then((response) => setApiStatus(response.ok ? 'online' : 'offline'))
      .catch(() => {
        if (!controller.signal.aborted) setApiStatus('offline')
      })

    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!token) return

    let active = true
    Promise.all([
      apiRequest<User>('/users/me', {}, token),
      apiRequest<LibraryEntry[]>('/library/', {}, token),
    ])
      .then(([profile, entries]) => {
        if (!active) return
        setUser(profile)
        setLibrary(entries)
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(cause instanceof Error ? cause.message : 'No se pudo cargar tu cuenta')
        localStorage.removeItem('book-tracker-token')
        setUser(null)
        setLibrary([])
        setToken(null)
      })

    return () => {
      active = false
    }
  }, [token])

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (authMode === 'register') {
        await apiRequest<User>('/users/', {
          method: 'POST',
          body: JSON.stringify({ username, email, password }),
        })
      }
      const session = await apiRequest<TokenResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      localStorage.setItem('book-tracker-token', session.access_token)
      setToken(session.access_token)
      setPassword('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo iniciar sesión')
    } finally {
      setBusy(false)
    }
  }

  async function searchBooks(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await apiRequest<SearchResponse>(
        `/books/search?q=${encodeURIComponent(query)}`,
        {},
        token,
      )
      setResults(response.results)
      if (response.results.length === 0) setNotice('No encontramos libros con esa búsqueda.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo buscar')
    } finally {
      setBusy(false)
    }
  }

  async function addBook(book: OpenLibraryBook) {
    if (!token) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest<LibraryEntry>(
        '/library/',
        {
          method: 'POST',
          body: JSON.stringify({ open_library_id: book.open_library_id }),
        },
        token,
      )
      const entries = await apiRequest<LibraryEntry[]>('/library/', {}, token)
      setLibrary(entries)
      setNotice(`"${book.title}" se agregó a tu biblioteca.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo agregar el libro')
    } finally {
      setBusy(false)
    }
  }

  async function updateStatus(entry: LibraryEntry, status: ReadingStatus) {
    if (!token) return
    setError('')
    try {
      const updated = await apiRequest<LibraryEntry>(
        `/library/${entry.id}`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
        token,
      )
      setLibrary((current) => current.map((item) => item.id === entry.id ? updated : item))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el estado')
    }
  }

  function signOut() {
    localStorage.removeItem('book-tracker-token')
    setUser(null)
    setLibrary([])
    setToken(null)
    setResults([])
    setError('')
    setNotice('')
  }

  const counts = library.reduce(
    (total, entry) => {
      total[entry.status] += 1
      return total
    },
    { want_to_read: 0, reading: 0, finished: 0, dropped: 0, on_hold: 0 },
  )

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Book Tracker, inicio">
          <span className="brand-mark">B</span>
          <span>book<span className="brand-light">tracker</span></span>
        </a>
        <div className="topbar-right">
          <span className={`api-status api-${apiStatus}`} role="status">
            <i />
            {apiStatus === 'checking'
              ? 'Conectando API'
              : apiStatus === 'online'
                ? 'API conectada'
                : 'API desconectada'}
          </span>
          {user && (
            <>
              <span className="welcome-user">Hola, {user.username}</span>
              <button className="text-button" onClick={signOut}>Salir</button>
            </>
          )}
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-line" /> TU PRÓXIMO CAPÍTULO EMPIEZA AQUÍ</span>
          <h1>Un lugar para<br />cada <em>historia.</em></h1>
          <p>Encuentra tu próxima lectura, organiza tu biblioteca y sigue tu progreso, página a página.</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="sun-disc" />
          <div className="book-stack stack-back"><span /></div>
          <div className="book-stack stack-middle"><span /></div>
          <div className="book-stack stack-front"><span /></div>
          <div className="art-spark spark-one">✳</div>
          <div className="art-spark spark-two">✳</div>
          <div className="art-caption">LEE A TU<br />PROPIO RITMO</div>
        </div>
      </section>

      {(error || notice) && (
        <div className={`feedback ${error ? 'feedback-error' : 'feedback-success'}`} role="status">
          <span>{error || notice}</span>
          <button onClick={() => { setError(''); setNotice('') }} aria-label="Cerrar mensaje">×</button>
        </div>
      )}

      {!token ? (
        <section className="auth-layout">
          <div className="intro-note">
            <span className="section-kicker">EMPIEZA TU COLECCIÓN</span>
            <h2>Las buenas historias<br />merecen quedarse.</h2>
            <p>Crea tu cuenta para guardar libros, descubrir nuevas lecturas y volver siempre al punto donde lo dejaste.</p>
            <div className="note-decoration"><span>“</span><div>Una biblioteca no es un lujo, sino una de las necesidades de la vida.</div><small>— Henry Ward Beecher</small></div>
          </div>
          <div className="auth-card">
            <div className="auth-tabs" role="tablist">
              <button className={authMode === 'login' ? 'active' : ''} onClick={() => setAuthMode('login')} role="tab" aria-selected={authMode === 'login'}>Iniciar sesión</button>
              <button className={authMode === 'register' ? 'active' : ''} onClick={() => setAuthMode('register')} role="tab" aria-selected={authMode === 'register'}>Crear cuenta</button>
            </div>
            <h2>{authMode === 'login' ? 'Qué bueno verte.' : 'Tu historia comienza.'}</h2>
            <p className="form-subtitle">{authMode === 'login' ? 'Continúa justo donde lo dejaste.' : 'Crea tu espacio personal de lectura.'}</p>
            <form onSubmit={handleAuth}>
              {authMode === 'register' && (
                <label>
                  Nombre de usuario
                  <input value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={50} autoComplete="username" required placeholder="cómo te llamamos" />
                </label>
              )}
              <label>
                Correo electrónico
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required placeholder="tu@correo.com" />
              </label>
              <label>
                Contraseña
                <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={128} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} required placeholder="Al menos 8 caracteres" />
              </label>
              <button className="primary-button auth-submit" disabled={busy}>
                {busy ? 'Un momento...' : authMode === 'login' ? 'Entrar a mi biblioteca' : 'Crear mi cuenta'}
                <span aria-hidden="true">→</span>
              </button>
            </form>
            <div className="secure-note"><span aria-hidden="true">✦</span> Tus lecturas, siempre tuyas.</div>
          </div>
        </section>
      ) : (
        <section className="library-section">
          <div className="section-heading">
            <div>
              <span className="section-kicker">TU RINCÓN DE LECTURA</span>
              <h2>Mi biblioteca<span className="heading-count">{library.length.toString().padStart(2, '0')}</span></h2>
            </div>
            <div className="library-summary">
              <span><i className="dot dot-reading" /> {counts.reading} leyendo</span>
              <span><i className="dot dot-finished" /> {counts.finished} terminados</span>
              <span><i className="dot dot-pending" /> {counts.want_to_read} pendientes</span>
            </div>
          </div>

          <form className="search-bar" onSubmit={searchBooks}>
            <span className="search-icon" aria-hidden="true">⌕</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} minLength={2} maxLength={100} placeholder="Busca por título, autor o ISBN..." aria-label="Buscar libros" required />
            <button className="primary-button" disabled={busy || query.trim().length < 2}>{busy ? 'Buscando...' : 'Explorar libros'} <span aria-hidden="true">→</span></button>
          </form>

          {results.length > 0 && (
            <div className="results-block">
              <div className="subsection-title"><h3>Resultados de búsqueda</h3><span>{results.length} libros</span></div>
              <div className="book-grid search-results">
                {results.map((book) => (
                  <article className="book-card search-card" key={book.open_library_id}>
                    <BookCover book={book} />
                    <div className="book-info">
                      <span className="book-year">{book.publication_year ?? 'EDICIÓN ABIERTA'}</span>
                      <h4>{book.title}</h4>
                      <p>{book.author_names.join(', ') || 'Autor desconocido'}</p>
                      <button className="add-button" onClick={() => addBook(book)} disabled={busy}>+ Añadir a mi biblioteca</button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          <div className="subsection-title collection-title"><h3>Mis lecturas</h3><span>{library.length ? 'Tu colección personal' : 'Tu colección empieza con una historia'}</span></div>
          {library.length === 0 ? (
            <div className="empty-library">
              <div className="empty-icon">✳</div>
              <h3>Aún no hay libros en tus estantes</h3>
              <p>Busca un título arriba y empieza a construir tu biblioteca personal.</p>
            </div>
          ) : (
            <div className="book-grid">
              {library.map((entry) => (
                <article className="book-card library-card" key={entry.id}>
                  <BookCover book={entry.book} />
                  <div className="book-info">
                    <span className={`status-pill status-${entry.status}`}>{statusLabels[entry.status]}</span>
                    <h4>{entry.book.title}</h4>
                    <p>{entry.book.author_names.join(', ') || 'Autor desconocido'}</p>
                    {entry.book.total_pages && <span className="page-count">{entry.current_page} / {entry.book.total_pages} páginas</span>}
                    <label className="status-control">
                      <span className="sr-only">Estado de lectura</span>
                      <select value={entry.status} onChange={(event) => updateStatus(entry, event.target.value as ReadingStatus)}>
                        {Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                      </select>
                    </label>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <footer className="footer">
        <a className="brand footer-brand" href="/"><span className="brand-mark">B</span><span>book<span className="brand-light">tracker</span></span></a>
        <span>Hecho para quienes siempre tienen un libro cerca.</span>
        <span className="footer-flourish">LEE · GUARDA · VUELVE</span>
      </footer>
    </main>
  )
}

function BookCover({ book }: { book: Pick<BookResponse, 'title' | 'cover_url'> }) {
  return (
    <div className="book-cover">
      {book.cover_url
        ? <img src={book.cover_url} alt={`Portada de ${book.title}`} loading="lazy" />
        : <div className="cover-placeholder"><span>BOOK<br />TRACKER</span><i aria-hidden="true">✳</i></div>}
    </div>
  )
}

export default App

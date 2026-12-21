export type AuthMode = 'login' | 'register'
export type ReadingStatus = 'want_to_read' | 'reading' | 'finished' | 'dropped' | 'on_hold'
export type ApiStatus = 'checking' | 'online' | 'offline'
export type Theme = 'light' | 'dark'

export interface ApiError {
  detail?: string
}

export interface User {
  id: number
  username: string
  email: string
}

export interface TokenResponse {
  access_token: string
  token_type: string
}

export interface OpenLibraryBook {
  open_library_id: string
  title: string
  author_names: string[]
  publication_year: number | null
  cover_url: string | null
  isbn: string | null
  language: string | null
  total_pages: number | null
}

export interface SearchResponse {
  results: OpenLibraryBook[]
}

export interface BookResponse {
  id: number
  open_library_id: string | null
  title: string
  author_names: string[]
  publication_year: number | null
  cover_url: string | null
  total_pages: number | null
}

export interface LibraryEntry {
  id: number
  status: ReadingStatus
  current_page: number
  start_date: string | null
  finish_date: string | null
  book: BookResponse
}

export const statusLabels: Record<ReadingStatus, string> = {
  want_to_read: 'Pendiente',
  reading: 'Leyendo',
  finished: 'Terminado',
  dropped: 'Abandonado',
  on_hold: 'En pausa',
}

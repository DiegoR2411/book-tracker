export type AuthMode = 'login' | 'register'
export type ReadingStatus = 'want_to_read' | 'reading' | 'finished' | 'dropped' | 'on_hold'
export type StatusFilter = 'all' | ReadingStatus
export type ApiStatus = 'checking' | 'online' | 'offline'
export type Theme = 'light' | 'dark'

export interface ApiValidationIssue {
  msg?: string
}

export interface ApiError {
  detail?: string | ApiValidationIssue[]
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
  isbn: string | null
  language: string | null
  total_pages: number | null
}

export interface LibraryEntry {
  id: number
  status: ReadingStatus
  current_page: number
  re_read_count: number
  added_at: string
  start_date: string | null
  finish_date: string | null
  book: BookResponse
}

export interface Review {
  id: number
  user_id: number
  username: string
  book_id: number
  rating: number | null
  content: string | null
  contains_spoilers: boolean
  created_at: string
  updated_at: string
}

export interface ReviewPayload {
  rating: number | null
  content: string | null
  contains_spoilers: boolean
}

export interface LibraryBookDetail extends LibraryEntry {
  reviews: Review[]
}

export const statusLabels: Record<ReadingStatus, string> = {
  want_to_read: 'Pendiente',
  reading: 'Leyendo',
  finished: 'Terminado',
  on_hold: 'En pausa',
  dropped: 'Abandonado',
}

export const orderedStatuses: ReadingStatus[] = [
  'reading',
  'want_to_read',
  'finished',
  'on_hold',
  'dropped',
]

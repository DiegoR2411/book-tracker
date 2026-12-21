export type AuthMode = 'login' | 'register' | 'forgot' | 'reset'
export type ReadingStatus = 'want_to_read' | 'reading' | 'finished' | 'dropped' | 'on_hold'
export type StatusFilter = 'all' | ReadingStatus | 'rereads'
export type LibrarySort = 'recent' | 'title' | 'author' | 'progress' | 'rating' | 'year'
export type LibraryViewMode = 'grid' | 'compact'
export type AppPage = 'community' | 'library'
export type WorkspaceTab = 'home' | 'library' | 'rereads' | 'discover'
export type ApiStatus = 'checking' | 'online' | 'offline'
export type Theme = 'light' | 'dark'

export interface ApiValidationIssue {
  msg?: string
}

export interface ApiError {
  detail?: string | ApiValidationIssue[]
}

export interface ReadingStats {
  total_books: number
  want_to_read: number
  reading: number
  finished: number
  on_hold: number
  dropped: number
  rereading: number
  total_rereads: number
  finished_this_year: number
  total_pages_read: number
  total_reviews: number
  average_rating: number | null
}

export interface User {
  id: number
  username: string
  email: string
  display_name?: string | null
  bio?: string | null
  favorite_genre?: string | null
  annual_reading_goal?: number | null
  is_public?: boolean
  created_at?: string
}

export interface UserProfile extends User {
  display_name: string | null
  bio: string | null
  favorite_genre: string | null
  annual_reading_goal: number | null
  is_public: boolean
  created_at: string
  stats: ReadingStats
}

export interface UserProfileUpdatePayload {
  username?: string
  display_name?: string | null
  bio?: string | null
  favorite_genre?: string | null
  annual_reading_goal?: number | null
  is_public?: boolean
}

export interface ProfileBookSummary {
  book_id: number
  open_library_id: string | null
  title: string
  author_names: string[]
  cover_url: string | null
  status: ReadingStatus
  current_page: number
  total_pages: number | null
  finish_date: string | null
}

export interface ProfileReviewSummary {
  id: number
  book_id: number
  book_title: string
  book_cover_url: string | null
  rating: number | null
  content: string | null
  contains_spoilers: boolean
  created_at: string
}

export interface PublicUserProfile {
  id: number
  username: string
  display_name: string | null
  bio: string | null
  favorite_genre: string | null
  annual_reading_goal: number | null
  is_public: boolean
  created_at: string
  stats: ReadingStats
  currently_reading: ProfileBookSummary[]
  recent_finished: ProfileBookSummary[]
  recent_reviews: ProfileReviewSummary[]
}

export interface TokenResponse {
  access_token: string
  refresh_token?: string
  token_type: string
}

export interface ForgotPasswordResponse {
  message: string
  dev_reset_token?: string | null
}

export interface OpenLibraryBook {
  open_library_id: string
  title: string
  author_names: string[]
  description?: string | null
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
  description: string | null
  publication_year: number | null
  cover_url: string | null
  isbn: string | null
  language: string | null
  total_pages: number | null
  average_rating: number | null
  review_count: number
}

export interface ShelfTag {
  id: number
  name: string
  color: string
}

export interface Shelf extends ShelfTag {
  book_count: number
  created_at: string
}

export interface ReadingNote {
  id: number
  library_id: number
  content: string
  page_number: number | null
  is_quote: boolean
  created_at: string
  updated_at: string
}

export interface ReadingNotePayload {
  content: string
  page_number: number | null
  is_quote: boolean
}

export interface LibraryEntry {
  id: number
  status: ReadingStatus
  current_page: number
  re_read_count: number
  added_at: string
  start_date: string | null
  finish_date: string | null
  user_rating: number | null
  shelves?: ShelfTag[]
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
  notes?: ReadingNote[]
}

export interface LibraryCounts {
  total: number
  want_to_read: number
  reading: number
  finished: number
  on_hold: number
  dropped: number
  rereads: number
  total_pages_read: number
  finished_this_year: number
}

export interface LibraryPageResponse {
  items: LibraryEntry[]
  total: number
  limit: number
  offset: number
  counts: LibraryCounts
  owned_open_library_ids: Record<string, number>
}

export interface BookPreview {
  open_library_id: string
  title: string
  author_names: string[]
  description: string | null
  subjects: string[]
  publication_year: number | null
  cover_url: string | null
  isbn: string | null
  language: string | null
  total_pages: number | null
  catalog_book_id: number | null
  in_library: boolean
  library_entry_id: number | null
  average_rating: number | null
  review_count: number
  reviews: Review[]
}

export type RecommendationSource =
  | 'rated_author'
  | 'favorite_genre'
  | 'library_author'
  | 'popular'

export interface RecommendationItem {
  book: OpenLibraryBook
  reason: string
  source: RecommendationSource
}

export interface RecommendationsResponse {
  based_on: string[]
  recommendations: RecommendationItem[]
}

export interface CsvImportErrorItem {
  row: number
  title: string | null
  reason: string
}

export interface CsvImportSummary {
  imported: number
  skipped_duplicates: number
  skipped_invalid: number
  shelves_created: number
  reviews_imported: number
  notes_imported: number
  errors: CsvImportErrorItem[]
}

export interface CommunityStats {
  total_readers: number
  total_books: number
  total_reviews: number
  currently_reading_now: number
}

export interface CommunityBookItem {
  book_id: number
  open_library_id: string | null
  title: string
  author_names: string[]
  cover_url: string | null
  publication_year: number | null
  total_pages: number | null
  average_rating: number | null
  review_count: number
  readers_count: number
}

export interface CommunityReviewItem {
  id: number
  rating: number | null
  content: string | null
  contains_spoilers: boolean
  created_at: string
  username: string
  display_name: string | null
  book_id: number
  open_library_id: string | null
  book_title: string
  book_authors: string[]
  book_cover_url: string | null
  book_publication_year: number | null
  book_total_pages: number | null
}

export interface CommunityReaderItem {
  username: string
  display_name: string | null
  bio: string | null
  favorite_genre: string | null
  books_count: number
  finished_count: number
  reviews_count: number
  currently_reading_title: string | null
}

export interface CommunityReadingItem {
  entry_id: number
  username: string
  display_name: string | null
  current_page: number
  total_pages: number | null
  re_read_count: number
  book_id: number
  open_library_id: string | null
  book_title: string
  book_authors: string[]
  book_cover_url: string | null
  book_publication_year: number | null
}

export type CommunityBrowseSection = 'readers' | 'books' | 'reviews' | 'reading'

export interface CommunityBrowseResponse {
  section: CommunityBrowseSection
  total: number
  books: CommunityBookItem[]
  readers: CommunityReaderItem[]
  reviews: CommunityReviewItem[]
  reading_now: CommunityReadingItem[]
}

export interface CommunityOverview {
  stats: CommunityStats
  top_rated_books: CommunityBookItem[]
  popular_books: CommunityBookItem[]
  recent_reviews: CommunityReviewItem[]
  readers: CommunityReaderItem[]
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

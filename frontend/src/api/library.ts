import type {
  BookPreview,
  CsvImportSummary,
  LibraryBookDetail,
  LibraryEntry,
  ReadingStatus,
  SearchResponse,
} from '../types/api'
import { apiRequest } from './client'

export function searchCatalogBooks(
  query: string,
  token: string,
  genre?: string | null,
): Promise<SearchResponse> {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  if (genre && genre.trim()) params.set('genre', genre.trim())
  return apiRequest<SearchResponse>(`/books/search?${params.toString()}`, {}, token)
}

export function getCatalogBookPreview(
  openLibraryId: string,
  token: string,
): Promise<BookPreview> {
  return apiRequest<BookPreview>(
    `/books/${encodeURIComponent(openLibraryId)}`,
    {},
    token,
  )
}

export function listLibraryEntries(
  token: string,
  status?: ReadingStatus,
): Promise<LibraryEntry[]> {
  const params = status ? `?status=${encodeURIComponent(status)}` : ''
  return apiRequest<LibraryEntry[]>(`/library${params}`, {}, token)
}

export function getLibraryEntryDetail(
  entryId: number,
  token: string,
): Promise<LibraryBookDetail> {
  return apiRequest<LibraryBookDetail>(`/library/${entryId}`, {}, token)
}

export function addLibraryBook(
  openLibraryId: string,
  token: string,
  status: ReadingStatus = 'want_to_read',
  totalPages?: number | null,
): Promise<LibraryEntry> {
  const payload: {
    open_library_id: string
    status: ReadingStatus
    total_pages?: number
  } = { open_library_id: openLibraryId, status }
  if (totalPages !== undefined && totalPages !== null) {
    payload.total_pages = totalPages
  }
  return apiRequest<LibraryEntry>(
    '/library',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function updateLibraryStatus(
  entryId: number,
  status: ReadingStatus,
  token: string,
): Promise<LibraryEntry> {
  return apiRequest<LibraryEntry>(
    `/library/${entryId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
    token,
  )
}

export function updateLibraryProgress(
  entryId: number,
  currentPage: number,
  token: string,
  totalPages?: number | null,
): Promise<LibraryEntry> {
  const payload: { current_page: number; total_pages?: number } = {
    current_page: currentPage,
  }
  if (totalPages !== undefined && totalPages !== null) {
    payload.total_pages = totalPages
  }
  return apiRequest<LibraryEntry>(
    `/library/${entryId}/progress`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function updateLibraryDates(
  entryId: number,
  payload: { start_date: string | null; finish_date: string | null },
  token: string,
): Promise<LibraryEntry> {
  return apiRequest<LibraryEntry>(
    `/library/${entryId}/dates`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function startLibraryReread(
  entryId: number,
  token: string,
): Promise<LibraryEntry> {
  return apiRequest<LibraryEntry>(
    `/library/${entryId}/reread`,
    {
      method: 'POST',
    },
    token,
  )
}

export function enrichLibraryEntry(
  entryId: number,
  token: string,
): Promise<LibraryBookDetail> {
  return apiRequest<LibraryBookDetail>(
    `/library/${entryId}/enrich`,
    {
      method: 'POST',
    },
    token,
  )
}

export function removeLibraryEntry(entryId: number, token: string): Promise<void> {
  return apiRequest<void>(
    `/library/${entryId}`,
    {
      method: 'DELETE',
    },
    token,
  )
}

export function importLibraryCsv(
  payload: {
    csv_content: string
    import_shelves: boolean
    import_reviews: boolean
    import_notes: boolean
  },
  token: string,
): Promise<CsvImportSummary> {
  return apiRequest<CsvImportSummary>(
    '/library/import',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

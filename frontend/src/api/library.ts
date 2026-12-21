import type {
  BookPreview,
  LibraryBookDetail,
  LibraryEntry,
  ReadingStatus,
  SearchResponse,
} from '../types/api'
import { apiRequest } from './client'

export function searchCatalogBooks(
  query: string,
  token: string,
): Promise<SearchResponse> {
  return apiRequest<SearchResponse>(
    `/books/search?q=${encodeURIComponent(query)}`,
    {},
    token,
  )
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
): Promise<LibraryEntry> {
  return apiRequest<LibraryEntry>(
    '/library',
    {
      method: 'POST',
      body: JSON.stringify({ open_library_id: openLibraryId, status }),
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
): Promise<LibraryEntry> {
  return apiRequest<LibraryEntry>(
    `/library/${entryId}/progress`,
    {
      method: 'PATCH',
      body: JSON.stringify({ current_page: currentPage }),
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

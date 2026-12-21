import type { LibraryEntry, ReadingStatus, SearchResponse } from '../types/api'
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

export function listLibraryEntries(token: string): Promise<LibraryEntry[]> {
  return apiRequest<LibraryEntry[]>('/library', {}, token)
}

export function addLibraryBook(
  openLibraryId: string,
  token: string,
): Promise<LibraryEntry> {
  return apiRequest<LibraryEntry>(
    '/library',
    {
      method: 'POST',
      body: JSON.stringify({ open_library_id: openLibraryId }),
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

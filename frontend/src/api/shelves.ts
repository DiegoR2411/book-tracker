import type {
  LibraryEntry,
  ReadingNote,
  ReadingNotePayload,
  Shelf,
} from '../types/api'
import { apiRequest } from './client'

export function listShelves(token: string): Promise<Shelf[]> {
  return apiRequest<Shelf[]>('/shelves', {}, token)
}

export function createShelf(
  payload: { name: string; color: string },
  token: string,
): Promise<Shelf> {
  return apiRequest<Shelf>(
    '/shelves',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function updateShelf(
  shelfId: number,
  payload: { name?: string; color?: string },
  token: string,
): Promise<Shelf> {
  return apiRequest<Shelf>(
    `/shelves/${shelfId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function deleteShelf(shelfId: number, token: string): Promise<void> {
  return apiRequest<void>(`/shelves/${shelfId}`, { method: 'DELETE' }, token)
}

export function setEntryShelves(
  entryId: number,
  shelfIds: number[],
  token: string,
): Promise<LibraryEntry> {
  return apiRequest<LibraryEntry>(
    `/library/${entryId}/shelves`,
    {
      method: 'PUT',
      body: JSON.stringify({ shelf_ids: shelfIds }),
    },
    token,
  )
}

export function createReadingNote(
  entryId: number,
  payload: ReadingNotePayload,
  token: string,
): Promise<ReadingNote> {
  return apiRequest<ReadingNote>(
    `/library/${entryId}/notes`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function updateReadingNote(
  entryId: number,
  noteId: number,
  payload: Partial<ReadingNotePayload>,
  token: string,
): Promise<ReadingNote> {
  return apiRequest<ReadingNote>(
    `/library/${entryId}/notes/${noteId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function deleteReadingNote(
  entryId: number,
  noteId: number,
  token: string,
): Promise<void> {
  return apiRequest<void>(
    `/library/${entryId}/notes/${noteId}`,
    { method: 'DELETE' },
    token,
  )
}

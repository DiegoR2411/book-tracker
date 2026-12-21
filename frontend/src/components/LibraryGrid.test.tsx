import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { LibraryEntry } from '../types/api'
import { LibraryGrid } from './LibraryGrid'

const finishedEntry: LibraryEntry = {
  id: 1,
  status: 'finished',
  current_page: 0,
  re_read_count: 1,
  added_at: '2026-12-20T12:00:00Z',
  start_date: '2026-12-01',
  finish_date: '2026-12-10',
  user_rating: 5,
  book: {
    id: 10,
    open_library_id: 'OL27482W',
    title: 'The Hobbit',
    author_names: ['J. R. R. Tolkien'],
    description: 'An unexpected journey.',
    publication_year: 1937,
    cover_url: null,
    isbn: null,
    language: 'en',
    total_pages: null,
    average_rating: 5,
    review_count: 1,
  },
}

const readingEntry: LibraryEntry = {
  id: 2,
  status: 'reading',
  current_page: 100,
  re_read_count: 0,
  added_at: '2026-12-21T12:00:00Z',
  start_date: '2026-12-15',
  finish_date: null,
  user_rating: null,
  book: {
    id: 11,
    open_library_id: 'OL123W',
    title: 'Dune',
    author_names: ['Frank Herbert'],
    description: 'Desert planet Arrakis.',
    publication_year: 1965,
    cover_url: null,
    isbn: null,
    language: 'en',
    total_pages: 400,
    average_rating: 4.5,
    review_count: 2,
  },
}

describe('LibraryGrid', () => {
  it('shows 100% progress for finished books, missing-pages prompt, and two-step removal', async () => {
    const user = userEvent.setup()
    const onRemoveEntry = vi.fn().mockResolvedValue(undefined)
    const onStatusFilterChange = vi.fn()

    render(
      <LibraryGrid
        library={[finishedEntry, readingEntry]}
        filteredLibrary={[finishedEntry, readingEntry]}
        statusFilter="all"
        libraryQuery=""
        sortBy="recent"
        counts={{ want_to_read: 0, reading: 1, finished: 1, on_hold: 0, dropped: 0 }}
        onStatusFilterChange={onStatusFilterChange}
        onLibraryQueryChange={vi.fn()}
        onSortByChange={vi.fn()}
        onUpdateStatus={vi.fn()}
        onSelectEntry={vi.fn()}
        onRemoveEntry={onRemoveEntry}
      />,
    )

    expect(screen.getByText('100%')).toBeInTheDocument()
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sin total de páginas/i })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Terminado/i }))
    expect(onStatusFilterChange).toHaveBeenCalledWith('finished')

    const removeButtons = screen.getAllByRole('button', { name: 'Quitar' })
    await user.click(removeButtons[0])
    expect(onRemoveEntry).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Sí' }))
    expect(onRemoveEntry).toHaveBeenCalledWith(finishedEntry)
  })
})

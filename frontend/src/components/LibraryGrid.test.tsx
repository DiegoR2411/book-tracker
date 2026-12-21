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
  it('supports 100% finished display, reread filter/action, quick progress, export, and removal', async () => {
    const user = userEvent.setup()
    const onRemoveEntry = vi.fn().mockResolvedValue(undefined)
    const onStatusFilterChange = vi.fn()
    const onQuickProgress = vi.fn().mockResolvedValue(undefined)
    const onStartReread = vi.fn().mockResolvedValue(undefined)
    const onExportCsv = vi.fn()

    render(
      <LibraryGrid
        library={[finishedEntry, readingEntry]}
        filteredLibrary={[finishedEntry, readingEntry]}
        statusFilter="all"
        libraryQuery=""
        sortBy="recent"
        counts={{ want_to_read: 0, reading: 1, finished: 1, on_hold: 0, dropped: 0 }}
        rereadCount={1}
        onStatusFilterChange={onStatusFilterChange}
        onLibraryQueryChange={vi.fn()}
        onSortByChange={vi.fn()}
        onUpdateStatus={vi.fn()}
        onQuickProgress={onQuickProgress}
        onStartReread={onStartReread}
        onExportCsv={onExportCsv}
        onSelectEntry={vi.fn()}
        onRemoveEntry={onRemoveEntry}
      />,
    )

    expect(screen.getByText('100%')).toBeInTheDocument()
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sin total de páginas/i })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Relecturas/i }))
    expect(onStatusFilterChange).toHaveBeenCalledWith('rereads')

    await user.click(screen.getByRole('button', { name: /Exportar CSV/i }))
    expect(onExportCsv).toHaveBeenCalledTimes(1)

    // Quick progress update on reading card
    const quickInput = screen.getByLabelText(/Actualizar página de Dune/i)
    await user.clear(quickInput)
    await user.type(quickInput, '150')
    await user.click(screen.getByRole('button', { name: 'Guardar pág.' }))
    expect(onQuickProgress).toHaveBeenCalledWith(readingEntry, 150)

    // Start re-read on finished card
    await user.click(screen.getByRole('button', { name: /Volver a leer/i }))
    expect(onStartReread).toHaveBeenCalledWith(finishedEntry)

    // Two-step removal
    const removeButtons = screen.getAllByRole('button', { name: 'Quitar' })
    await user.click(removeButtons[0])
    expect(onRemoveEntry).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Sí' }))
    expect(onRemoveEntry).toHaveBeenCalledWith(finishedEntry)
  })

  it('paginates large libraries and switches between grid and compact list views', async () => {
    localStorage.removeItem('book-tracker-view-mode')
    const user = userEvent.setup()

    const entries: LibraryEntry[] = Array.from({ length: 15 }, (_, index) => ({
      id: index + 1,
      status: 'want_to_read',
      current_page: 0,
      re_read_count: 0,
      added_at: '2026-12-21T12:00:00Z',
      start_date: null,
      finish_date: null,
      user_rating: null,
      book: {
        id: index + 100,
        open_library_id: `OL${index + 1}W`,
        title: `Book Number ${index + 1}`,
        author_names: [`Author ${index + 1}`],
        description: null,
        publication_year: 2000 + index,
        cover_url: null,
        isbn: null,
        language: 'en',
        total_pages: 200,
        average_rating: null,
        review_count: 0,
      },
    }))

    render(
      <LibraryGrid
        library={entries}
        filteredLibrary={entries}
        statusFilter="all"
        libraryQuery=""
        sortBy="recent"
        counts={{ want_to_read: 15, reading: 0, finished: 0, on_hold: 0, dropped: 0 }}
        rereadCount={0}
        onStatusFilterChange={vi.fn()}
        onLibraryQueryChange={vi.fn()}
        onSortByChange={vi.fn()}
        onUpdateStatus={vi.fn()}
        onQuickProgress={vi.fn().mockResolvedValue(undefined)}
        onStartReread={vi.fn().mockResolvedValue(undefined)}
        onExportCsv={vi.fn()}
        onSelectEntry={vi.fn()}
        onRemoveEntry={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    // Grid view defaults to 12 per page
    expect(screen.getByText('Book Number 1')).toBeInTheDocument()
    expect(screen.getByText('Book Number 12')).toBeInTheDocument()
    expect(screen.queryByText('Book Number 13')).not.toBeInTheDocument()
    expect(screen.getByText('Mostrando 1–12 de 15 libros')).toBeInTheDocument()

    // Navigate to page 2
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByText('Book Number 13')).toBeInTheDocument()
    expect(screen.getByText('Book Number 15')).toBeInTheDocument()
    expect(screen.queryByText('Book Number 1')).not.toBeInTheDocument()
    expect(screen.getByText('Mostrando 13–15 de 15 libros')).toBeInTheDocument()

    // Switch to compact list view (20 per page -> all 15 fit on page 1)
    await user.click(screen.getByRole('button', { name: /Lista/i }))
    expect(localStorage.getItem('book-tracker-view-mode')).toBe('compact')
    expect(screen.getByText('Book Number 1')).toBeInTheDocument()
    expect(screen.getByText('Book Number 15')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: /Paginación/i })).not.toBeInTheDocument()
  })

  it('supports filtering by custom shelves and creating or deleting shelves', async () => {
    localStorage.removeItem('book-tracker-view-mode')
    const user = userEvent.setup()
    const onSelectShelf = vi.fn()
    const onCreateShelf = vi.fn().mockResolvedValue(undefined)
    const onDeleteShelf = vi.fn().mockResolvedValue(undefined)

    const shelf = {
      id: 10,
      name: 'Favoritos',
      color: '#56428c',
      book_count: 1,
      created_at: '2026-12-21T10:00:00Z',
    }
    const taggedEntry: LibraryEntry = {
      ...finishedEntry,
      shelves: [{ id: 10, name: 'Favoritos', color: '#56428c' }],
    }

    render(
      <LibraryGrid
        library={[taggedEntry, readingEntry]}
        filteredLibrary={[taggedEntry, readingEntry]}
        statusFilter="all"
        libraryQuery=""
        sortBy="recent"
        counts={{ want_to_read: 0, reading: 1, finished: 1, on_hold: 0, dropped: 0 }}
        rereadCount={1}
        shelves={[shelf]}
        selectedShelfId={null}
        onSelectShelf={onSelectShelf}
        onCreateShelf={onCreateShelf}
        onDeleteShelf={onDeleteShelf}
        onStatusFilterChange={vi.fn()}
        onLibraryQueryChange={vi.fn()}
        onSortByChange={vi.fn()}
        onUpdateStatus={vi.fn()}
        onQuickProgress={vi.fn().mockResolvedValue(undefined)}
        onStartReread={vi.fn().mockResolvedValue(undefined)}
        onExportCsv={vi.fn()}
        onSelectEntry={vi.fn()}
        onRemoveEntry={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    // Filter by shelf
    await user.click(screen.getByRole('button', { name: /Favoritos 1/i }))
    expect(onSelectShelf).toHaveBeenCalledWith(10)

    // Create a new shelf
    await user.click(screen.getByRole('button', { name: '+ Nueva estantería' }))
    await user.type(screen.getByLabelText(/Nombre de la nueva estantería/i), '2026')
    await user.click(screen.getByRole('button', { name: 'Crear' }))
    expect(onCreateShelf).toHaveBeenCalledWith('2026', '#2c528c')

    // Delete shelf
    await user.click(screen.getByRole('button', { name: 'Eliminar estantería Favoritos' }))
    expect(onDeleteShelf).toHaveBeenCalledWith(shelf)
  })

  it('supports server-controlled pagination mode with totalFilteredCount and onPageChange', async () => {
    const user = userEvent.setup()
    const onPageChange = vi.fn()

    render(
      <LibraryGrid
        library={[finishedEntry, readingEntry]}
        filteredLibrary={[finishedEntry, readingEntry]}
        totalLibraryCount={30}
        totalFilteredCount={25}
        currentPage={1}
        onPageChange={onPageChange}
        viewMode="grid"
        onViewModeChange={vi.fn()}
        statusFilter="all"
        libraryQuery=""
        sortBy="recent"
        counts={{ want_to_read: 10, reading: 10, finished: 10, on_hold: 0, dropped: 0 }}
        rereadCount={2}
        onStatusFilterChange={vi.fn()}
        onLibraryQueryChange={vi.fn()}
        onSortByChange={vi.fn()}
        onUpdateStatus={vi.fn()}
        onQuickProgress={vi.fn().mockResolvedValue(undefined)}
        onStartReread={vi.fn().mockResolvedValue(undefined)}
        onExportCsv={vi.fn()}
        onSelectEntry={vi.fn()}
        onRemoveEntry={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    expect(screen.getByText('25 de 30 libros')).toBeInTheDocument()
    expect(screen.getByText('Mostrando 1–2 de 25 libros')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(onPageChange).toHaveBeenCalledWith(2)
  })
})

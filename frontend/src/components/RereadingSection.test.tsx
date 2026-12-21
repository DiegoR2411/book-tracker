import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { LibraryEntry } from '../types/api'
import { RereadingSection } from './RereadingSection'

const activeReread: LibraryEntry = {
  id: 1,
  status: 'reading',
  current_page: 75,
  re_read_count: 1,
  added_at: '2026-12-20T10:00:00Z',
  start_date: '2026-12-21',
  finish_date: null,
  user_rating: 5,
  book: {
    id: 10,
    open_library_id: 'OL1W',
    title: 'El extranjero',
    author_names: ['Albert Camus'],
    description: null,
    publication_year: 1942,
    cover_url: null,
    isbn: null,
    language: 'es',
    total_pages: 150,
    average_rating: 5,
    review_count: 1,
  },
}

describe('RereadingSection', () => {
  it('renders active re-reads with cycle number and progress', async () => {
    const user = userEvent.setup()
    const onSelectEntry = vi.fn()

    render(
      <RereadingSection
        entries={[activeReread]}
        hasFinishedBooks={true}
        busy={false}
        onSelectEntry={onSelectEntry}
        onStartReread={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    expect(screen.getByText(/Releyendo · Vuelta #2/i)).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Detalles y reseñas' }))
    expect(onSelectEntry).toHaveBeenCalledWith(activeReread)
  })

  it('shows a helpful empty state in standalone tab mode even with no finished books', () => {
    render(
      <RereadingSection
        entries={[]}
        hasFinishedBooks={false}
        busy={false}
        standalone
        onSelectEntry={vi.fn()}
        onStartReread={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    expect(screen.getByText(/Cuando termines un libro/i)).toBeInTheDocument()
  })
})

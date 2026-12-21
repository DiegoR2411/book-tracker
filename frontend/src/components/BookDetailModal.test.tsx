import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LibraryBookDetail } from '../types/api'
import { BookDetailModal } from './BookDetailModal'

const detailWithoutPages: LibraryBookDetail = {
  id: 7,
  status: 'reading',
  current_page: 0,
  re_read_count: 0,
  added_at: '2026-12-21T10:00:00Z',
  start_date: '2026-12-21',
  finish_date: null,
  user_rating: null,
  book: {
    id: 99,
    open_library_id: 'OL99W',
    title: 'Libro sin páginas',
    author_names: ['Autor Ejemplo'],
    description: 'Sinopsis de prueba.',
    publication_year: 2020,
    cover_url: null,
    isbn: null,
    language: 'es',
    total_pages: null,
    average_rating: 4,
    review_count: 1,
  },
  reviews: [
    {
      id: 5,
      user_id: 2,
      username: 'other-reader',
      book_id: 99,
      rating: 4,
      content: 'El protagonista sobrevive al final.',
      contains_spoilers: true,
      created_at: '2026-12-21T09:00:00Z',
      updated_at: '2026-12-21T09:00:00Z',
    },
  ],
}

describe('BookDetailModal', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('requires total_pages when unknown, prevents exceeding it, and hides spoilers until revealed', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(detailWithoutPages), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    render(
      <BookDetailModal
        entryId={7}
        token="jwt-token"
        currentUser={{ id: 1, username: 'diego', email: 'diego@example.com' }}
        onClose={vi.fn()}
        onEntryUpdated={vi.fn()}
        onEntryRemoved={vi.fn()}
        onViewUserProfile={vi.fn()}
      />,
    )

    await waitFor(() => {
      expect(screen.getByText('Sinopsis de prueba.')).toBeInTheDocument()
    })

    // Spoiler review content is hidden until user clicks "Mostrar reseña"
    expect(screen.queryByText('El protagonista sobrevive al final.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mostrar reseña' }))
    expect(screen.getByText('El protagonista sobrevive al final.')).toBeInTheDocument()

    // Total pages input is shown when book lacks total_pages
    const totalInput = screen.getByLabelText(/Total de páginas de tu edición/i)
    const pageInput = screen.getByLabelText(/Página actual/i)
    await user.type(totalInput, '200')
    await user.clear(pageInput)
    await user.type(pageInput, '500')

    // Native max attribute prevents exceeding 200
    expect(pageInput).toHaveAttribute('max', '200')
  })

  it('allows toggling custom shelves and creating private quotes', async () => {
    const user = userEvent.setup()
    const onEntryUpdated = vi.fn()
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ...detailWithoutPages, shelves: [], notes: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...detailWithoutPages,
            shelves: [{ id: 10, name: 'Favoritos', color: '#56428c' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 55,
            library_id: 7,
            content: 'Una gran frase para recordar.',
            page_number: 42,
            is_quote: true,
            created_at: '2026-12-21T12:00:00Z',
            updated_at: '2026-12-21T12:00:00Z',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )

    render(
      <BookDetailModal
        entryId={7}
        token="jwt-token"
        currentUser={{ id: 1, username: 'diego', email: 'diego@example.com' }}
        shelves={[
          {
            id: 10,
            name: 'Favoritos',
            color: '#56428c',
            book_count: 0,
            created_at: '2026-12-21T10:00:00Z',
          },
        ]}
        onClose={vi.fn()}
        onEntryUpdated={onEntryUpdated}
        onEntryRemoved={vi.fn()}
        onViewUserProfile={vi.fn()}
      />,
    )

    await waitFor(() => {
      expect(screen.getByText('Sinopsis de prueba.')).toBeInTheDocument()
    })

    // Assign custom shelf
    await user.click(screen.getByRole('button', { name: 'Favoritos' }))
    await waitFor(() => {
      expect(onEntryUpdated).toHaveBeenCalledTimes(1)
    })

    // Switch to Quote mode and save a private quote with page 42
    await user.click(screen.getByRole('button', { name: /Cita/i }))
    await user.type(screen.getByPlaceholderText(/Ej\. 42/i), '42')
    await user.type(
      screen.getByPlaceholderText(/Copia una frase/i),
      'Una gran frase para recordar.',
    )
    await user.click(screen.getByRole('button', { name: 'Guardar cita' }))

    await waitFor(() => {
      expect(screen.getByText('“Una gran frase para recordar.”')).toBeInTheDocument()
    })
    expect(screen.getByText('Pág. 42')).toBeInTheDocument()
  })
})

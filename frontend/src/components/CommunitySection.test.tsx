import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CommunityOverview } from '../types/api'
import { CommunitySection } from './CommunitySection'

const sampleOverview: CommunityOverview = {
  stats: {
    total_readers: 4,
    total_books: 12,
    total_reviews: 7,
    currently_reading_now: 3,
  },
  top_rated_books: [
    {
      book_id: 1,
      open_library_id: 'OL1W',
      title: 'The Hobbit',
      author_names: ['J. R. R. Tolkien'],
      cover_url: null,
      publication_year: 1937,
      total_pages: 310,
      average_rating: 4.9,
      review_count: 5,
      readers_count: 8,
    },
  ],
  popular_books: [
    {
      book_id: 2,
      open_library_id: 'OL2W',
      title: 'Dune',
      author_names: ['Frank Herbert'],
      cover_url: null,
      publication_year: 1965,
      total_pages: 412,
      average_rating: 4.6,
      review_count: 2,
      readers_count: 10,
    },
  ],
  recent_reviews: [
    {
      id: 101,
      rating: 5,
      content: 'The ending completely surprised me!',
      contains_spoilers: true,
      created_at: '2026-12-20T10:00:00Z',
      username: 'alice',
      display_name: 'Alice',
      book_id: 1,
      open_library_id: 'OL1W',
      book_title: 'The Hobbit',
      book_authors: ['J. R. R. Tolkien'],
      book_cover_url: null,
      book_publication_year: 1937,
      book_total_pages: 310,
    },
  ],
  readers: [
    {
      username: 'alice',
      display_name: 'Alice',
      bio: 'Fantasy and classics.',
      favorite_genre: 'Fantasy',
      books_count: 14,
      finished_count: 9,
      reviews_count: 4,
      currently_reading_title: 'Dune',
    },
  ],
}

describe('CommunitySection', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders global ratings, spoiler-gated reviews, and interactive reader discovery', async () => {
    const user = userEvent.setup()
    const onPreviewBook = vi.fn()
    const onAddBook = vi.fn()
    const onOpenLibraryEntry = vi.fn()
    const onViewUserProfile = vi.fn()

    render(
      <CommunitySection
        overview={sampleOverview}
        loading={false}
        error=""
        currentUsername="diego"
        entryIdByOpenLibraryId={new Map([['OL2W', 42]])}
        busy={false}
        onRefresh={vi.fn()}
        onPreviewBook={onPreviewBook}
        onAddBook={onAddBook}
        onOpenLibraryEntry={onOpenLibraryEntry}
        onViewUserProfile={onViewUserProfile}
      />,
    )

    expect(screen.getByText('#1')).toBeInTheDocument()
    expect(screen.getByText('★ 4.9')).toBeInTheDocument()
    expect(screen.getByText('8 lectores')).toBeInTheDocument()
    expect(screen.getByText('10 lectores')).toBeInTheDocument()

    // Spoiler hidden until clicked
    expect(screen.queryByText('The ending completely surprised me!')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mostrar reseña' }))
    expect(screen.getByText('The ending completely surprised me!')).toBeInTheDocument()

    // Open book already in library opens detail entry directly
    await user.click(screen.getByRole('button', { name: 'Abrir en mi biblioteca' }))
    expect(onOpenLibraryEntry).toHaveBeenCalledWith(42)

    // Add top-rated book not yet in library
    await user.click(screen.getByRole('button', { name: '+ Añadir' }))
    expect(onAddBook).toHaveBeenCalledWith(
      expect.objectContaining({ open_library_id: 'OL1W', title: 'The Hobbit' }),
    )

    // Preview top-rated book
    await user.click(screen.getByRole('button', { name: 'Ver sinopsis' }))
    expect(onPreviewBook).toHaveBeenCalledWith(
      expect.objectContaining({ open_library_id: 'OL1W' }),
    )

    // Visit reader via lookup form
    const lookupInput = screen.getByLabelText(/Buscar perfil de lector/i)
    await user.type(lookupInput, '@bob')
    await user.click(screen.getByRole('button', { name: 'Visitar' }))
    expect(onViewUserProfile).toHaveBeenCalledWith('bob')

    // Click reader card in Active Readers list
    await user.click(screen.getByRole('button', { name: /Fantasy and classics/i }))
    expect(onViewUserProfile).toHaveBeenCalledWith('alice')
  })

  it('opens an interactive catalog explorer when clicking a community stat card', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          section: 'books',
          total: 1,
          books: [
            {
              book_id: 99,
              open_library_id: 'OL99W',
              title: 'El extranjero',
              author_names: ['Albert Camus'],
              cover_url: null,
              publication_year: 1942,
              total_pages: 150,
              average_rating: 4.7,
              review_count: 3,
              readers_count: 6,
            },
          ],
          readers: [],
          reviews: [],
          reading_now: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    render(
      <CommunitySection
        token="jwt-token"
        overview={sampleOverview}
        loading={false}
        error=""
        currentUsername="diego"
        entryIdByOpenLibraryId={new Map()}
        busy={false}
        onRefresh={vi.fn()}
        onPreviewBook={vi.fn()}
        onAddBook={vi.fn()}
        onOpenLibraryEntry={vi.fn()}
        onViewUserProfile={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Libros en catálogo/i }))
    await waitFor(() => {
      expect(screen.getByText('El extranjero')).toBeInTheDocument()
    })
    expect(screen.getByText('1 de 1')).toBeInTheDocument()

    // Clicking the close button dismisses the explorer panel
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByText('El extranjero')).not.toBeInTheDocument()
  })
})

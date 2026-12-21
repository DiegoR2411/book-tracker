import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { LibraryEntry, RecommendationItem, UserProfile } from '../types/api'
import { HomeSection } from './HomeSection'

const CURRENT_YEAR = new Date().getFullYear()

const sampleUser: UserProfile = {
  id: 1,
  username: 'diego',
  email: 'diego@example.com',
  display_name: 'Diego',
  bio: null,
  favorite_genre: 'Sci-Fi',
  annual_reading_goal: 10,
  is_public: true,
  created_at: `${CURRENT_YEAR}-01-01T10:00:00Z`,
  stats: {
    total_books: 3,
    want_to_read: 1,
    reading: 1,
    finished: 1,
    on_hold: 0,
    dropped: 0,
    rereading: 0,
    total_rereads: 0,
    finished_this_year: 1,
    total_pages_read: 400,
    total_reviews: 1,
    average_rating: 5,
  },
}

const readingEntry: LibraryEntry = {
  id: 1,
  status: 'reading',
  current_page: 120,
  re_read_count: 0,
  added_at: `${CURRENT_YEAR}-06-01T10:00:00Z`,
  start_date: `${CURRENT_YEAR}-06-02`,
  finish_date: null,
  user_rating: null,
  book: {
    id: 10,
    open_library_id: 'OL1W',
    title: 'Dune',
    author_names: ['Frank Herbert'],
    description: null,
    publication_year: 1965,
    cover_url: null,
    isbn: null,
    language: 'en',
    total_pages: 400,
    average_rating: 4.8,
    review_count: 3,
  },
}

const finishedThisYearEntry: LibraryEntry = {
  id: 2,
  status: 'finished',
  current_page: 280,
  re_read_count: 0,
  added_at: `${CURRENT_YEAR}-02-01T10:00:00Z`,
  start_date: `${CURRENT_YEAR}-02-01`,
  finish_date: `${CURRENT_YEAR}-02-14`,
  user_rating: 5,
  book: {
    id: 11,
    open_library_id: 'OL2W',
    title: 'The Hobbit',
    author_names: ['J. R. R. Tolkien'],
    description: null,
    publication_year: 1937,
    cover_url: null,
    isbn: null,
    language: 'en',
    total_pages: 280,
    average_rating: 5,
    review_count: 2,
  },
}

const wantToReadEntry: LibraryEntry = {
  id: 3,
  status: 'want_to_read',
  current_page: 0,
  re_read_count: 0,
  added_at: `${CURRENT_YEAR}-06-05T10:00:00Z`,
  start_date: null,
  finish_date: null,
  user_rating: null,
  book: {
    id: 12,
    open_library_id: 'OL3W',
    title: 'Project Hail Mary',
    author_names: ['Andy Weir'],
    description: null,
    publication_year: 2021,
    cover_url: null,
    isbn: null,
    language: 'en',
    total_pages: 496,
    average_rating: null,
    review_count: 0,
  },
}

const recommendation: RecommendationItem = {
  source: 'library_author',
  reason: 'Más de Frank Herbert',
  book: {
    open_library_id: 'OL99W',
    title: 'Dune Messiah',
    author_names: ['Frank Herbert'],
    publication_year: 1969,
    cover_url: null,
    isbn: null,
    language: 'en',
    total_pages: 256,
  },
}

describe('HomeSection', () => {
  it('displays active reading spotlight, annual goal, up-next shelf, and recommendations', async () => {
    const user = userEvent.setup()
    const onQuickProgress = vi.fn().mockResolvedValue(undefined)
    const onUpdateStatus = vi.fn()
    const onNavigateTab = vi.fn()
    const onAddBook = vi.fn()

    render(
      <HomeSection
        user={sampleUser}
        library={[readingEntry, finishedThisYearEntry, wantToReadEntry]}
        counts={{ want_to_read: 1, reading: 1, finished: 1, on_hold: 0, dropped: 0 }}
        totalPagesRead={400}
        rereadCount={0}
        recommendations={[recommendation]}
        existingOpenLibraryIds={new Set(['OL1W', 'OL2W', 'OL3W'])}
        busy={false}
        onSelectEntry={vi.fn()}
        onQuickProgress={onQuickProgress}
        onUpdateStatus={onUpdateStatus}
        onOpenProfile={vi.fn()}
        onNavigateTab={onNavigateTab}
        onPreviewBook={vi.fn()}
        onAddBook={onAddBook}
      />,
    )

    expect(screen.getByText('Hola, Diego')).toBeInTheDocument()
    expect(screen.getByText('1 de 10 libros terminados')).toBeInTheDocument()
    expect(screen.getByText('10%')).toBeInTheDocument()
    expect(screen.getByText('Dune')).toBeInTheDocument()
    expect(screen.getByText('30%')).toBeInTheDocument()
    expect(screen.getByText('Project Hail Mary')).toBeInTheDocument()
    expect(screen.getByText('Dune Messiah')).toBeInTheDocument()

    // Inline quick progress update
    const quickInput = screen.getByLabelText(/Actualizar página de Dune/i)
    await user.clear(quickInput)
    await user.type(quickInput, '200')
    await user.click(screen.getByRole('button', { name: 'Guardar pág.' }))
    expect(onQuickProgress).toHaveBeenCalledWith(readingEntry, 200)

    // Quick finish from spotlight
    await user.click(screen.getByRole('button', { name: '✓ Terminar' }))
    expect(onUpdateStatus).toHaveBeenCalledWith(readingEntry, 'finished')

    // Start reading from Up Next
    await user.click(screen.getByRole('button', { name: 'Empezar a leer' }))
    expect(onUpdateStatus).toHaveBeenCalledWith(wantToReadEntry, 'reading')

    // Jump to Discover
    await user.click(screen.getByRole('button', { name: /Ver más en Descubrir/i }))
    expect(onNavigateTab).toHaveBeenCalledWith('discover')

    // Add recommended book
    await user.click(screen.getByRole('button', { name: '+ Añadir' }))
    expect(onAddBook).toHaveBeenCalledWith(recommendation.book)
  })

  it('shows empty reading CTA and goal setup prompt when user has no active books or goal', async () => {
    const user = userEvent.setup()
    const onOpenProfile = vi.fn()
    const onConfigureGoal = vi.fn()
    const onNavigateTab = vi.fn()

    render(
      <HomeSection
        user={{ ...sampleUser, annual_reading_goal: null }}
        library={[]}
        counts={{ want_to_read: 0, reading: 0, finished: 0, on_hold: 0, dropped: 0 }}
        totalPagesRead={0}
        rereadCount={0}
        recommendations={[]}
        existingOpenLibraryIds={new Set()}
        busy={false}
        onSelectEntry={vi.fn()}
        onQuickProgress={vi.fn().mockResolvedValue(undefined)}
        onUpdateStatus={vi.fn()}
        onOpenProfile={onOpenProfile}
        onConfigureGoal={onConfigureGoal}
        onNavigateTab={onNavigateTab}
        onPreviewBook={vi.fn()}
        onAddBook={vi.fn()}
      />,
    )

    expect(screen.getByText(/No estás leyendo ningún libro/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Configurar meta' }))
    expect(onConfigureGoal).toHaveBeenCalledTimes(1)
    expect(onOpenProfile).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Mi perfil' }))
    expect(onOpenProfile).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Descubrir libros' }))
    expect(onNavigateTab).toHaveBeenCalledWith('discover')
  })
})

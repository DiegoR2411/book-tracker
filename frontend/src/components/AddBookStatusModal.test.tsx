import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { OpenLibraryBook } from '../types/api'
import { AddBookStatusModal } from './AddBookStatusModal'

const sampleBook: OpenLibraryBook = {
  open_library_id: 'OL27482W',
  title: 'El extranjero',
  author_names: ['Albert Camus'],
  publication_year: 1942,
  cover_url: null,
  isbn: null,
  language: 'es',
  total_pages: null,
}

describe('AddBookStatusModal', () => {
  it('lets the user choose initial status and optional total pages when catalog lacks them', async () => {
    const user = userEvent.setup()
    const onSelectStatus = vi.fn()
    const onClose = vi.fn()

    render(
      <AddBookStatusModal
        book={sampleBook}
        busy={false}
        onClose={onClose}
        onSelectStatus={onSelectStatus}
      />,
    )

    const pagesInput = screen.getByLabelText(/Total de páginas de tu edición/i)
    await user.type(pagesInput, '143')
    await user.click(screen.getByRole('button', { name: /Terminado/i }))

    expect(onSelectStatus).toHaveBeenCalledWith(sampleBook, 'finished', 143)
  })

  it('omits total pages input when catalog already provides total_pages', async () => {
    const user = userEvent.setup()
    const onSelectStatus = vi.fn()

    render(
      <AddBookStatusModal
        book={{ ...sampleBook, total_pages: 310 }}
        busy={false}
        onClose={vi.fn()}
        onSelectStatus={onSelectStatus}
      />,
    )

    expect(screen.queryByLabelText(/Total de páginas de tu edición/i)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Leyendo/i }))
    expect(onSelectStatus).toHaveBeenCalledWith(
      { ...sampleBook, total_pages: 310 },
      'reading',
      null,
    )
  })
})

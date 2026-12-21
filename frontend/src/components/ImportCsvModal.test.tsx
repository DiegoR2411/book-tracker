import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ImportCsvModal } from './ImportCsvModal'

describe('ImportCsvModal', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uploads a Goodreads CSV file and displays the import summary', async () => {
    const user = userEvent.setup()
    const onImported = vi.fn().mockResolvedValue(undefined)
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          imported: 12,
          skipped_duplicates: 2,
          skipped_invalid: 0,
          shelves_created: 3,
          reviews_imported: 5,
          notes_imported: 1,
          errors: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    render(
      <ImportCsvModal
        token="jwt-token"
        onClose={vi.fn()}
        onImported={onImported}
      />,
    )

    const csvFile = new File(
      ['Title,Author,Exclusive Shelf\nDune,Frank Herbert,read\n'],
      'goodreads_library_export.csv',
      { type: 'text/csv' },
    )
    const input = screen.getByLabelText(/Archivo CSV/i)
    await user.upload(input, csvFile)

    await user.click(screen.getByRole('button', { name: 'Importar libros' }))

    await waitFor(() => {
      expect(screen.getByText('Importación completada')).toBeInTheDocument()
    })

    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(onImported).toHaveBeenCalledWith(
      expect.objectContaining({ imported: 12, shelves_created: 3 }),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/library/import',
      expect.objectContaining({ method: 'POST' }),
    )
  })
})

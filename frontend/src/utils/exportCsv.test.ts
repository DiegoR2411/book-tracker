import { describe, expect, it } from 'vitest'
import type { LibraryEntry } from '../types/api'
import { buildLibraryCsv } from './exportCsv'

describe('buildLibraryCsv', () => {
  it('formats entries with RFC4180 quoting, Releyendo label, and formula escaping', () => {
    const entries: LibraryEntry[] = [
      {
        id: 1,
        status: 'reading',
        current_page: 50,
        re_read_count: 1,
        added_at: '2026-12-21T10:00:00Z',
        start_date: '2026-12-21',
        finish_date: null,
        user_rating: 5,
        book: {
          id: 10,
          open_library_id: 'OL1W',
          title: '=SUM(A1:A2), "Quoted"',
          author_names: ['Author One', 'Author Two'],
          description: null,
          publication_year: 2000,
          cover_url: null,
          isbn: '9780000000000',
          language: 'es',
          total_pages: 200,
          average_rating: 5,
          review_count: 1,
        },
      },
    ]

    const csv = buildLibraryCsv(entries)
    const lines = csv.split('\r\n')

    expect(lines[0]).toBe(
      'Title,Author,ISBN,Status,Current Page,Total Pages,My Rating,Re-reads,Start Date,Finish Date,Added At',
    )
    expect(lines[1]).toContain('"\'=SUM(A1:A2), ""Quoted"""')
    expect(lines[1]).toContain('Author One; Author Two')
    expect(lines[1]).toContain(',Releyendo,50,200,5,1,2026-12-21,,2026-12-21T10:00:00Z')
  })
})

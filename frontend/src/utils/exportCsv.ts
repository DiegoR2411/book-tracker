import { statusLabels } from '../types/api'
import type { LibraryEntry } from '../types/api'

const FORMULA_PREFIXES = new Set(['=', '+', '-', '@', '\t', '\r'])

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  let text = String(value)
  if (text.length > 0 && FORMULA_PREFIXES.has(text[0])) {
    text = `'${text}`
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`
  }
  return text
}

export function buildLibraryCsv(entries: LibraryEntry[]): string {
  const headers = [
    'Title',
    'Author',
    'ISBN',
    'Status',
    'Current Page',
    'Total Pages',
    'My Rating',
    'Re-reads',
    'Start Date',
    'Finish Date',
    'Added At',
  ]

  const rows = entries.map((entry) => {
    const statusLabel =
      entry.status === 'reading' && entry.re_read_count > 0
        ? 'Releyendo'
        : statusLabels[entry.status]

    return [
      entry.book.title,
      entry.book.author_names.join('; '),
      entry.book.isbn,
      statusLabel,
      entry.current_page,
      entry.book.total_pages,
      entry.user_rating,
      entry.re_read_count,
      entry.start_date,
      entry.finish_date,
      entry.added_at,
    ]
      .map(escapeCsvCell)
      .join(',')
  })

  return [headers.join(','), ...rows].join('\r\n')
}

export function downloadLibraryCsv(entries: LibraryEntry[]): void {
  const csv = `\uFEFF${buildLibraryCsv(entries)}`
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const dateStamp = new Date().toISOString().slice(0, 10)
  const link = document.createElement('a')
  link.href = url
  link.download = `book-tracker-library-${dateStamp}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

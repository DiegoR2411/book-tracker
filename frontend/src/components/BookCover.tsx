import type { BookResponse } from '../types/api'

interface BookCoverProps {
  book: Pick<BookResponse, 'title' | 'cover_url'>
}

export function BookCover({ book }: BookCoverProps) {
  return (
    <div className="book-cover">
      {book.cover_url ? (
        <img src={book.cover_url} alt={`Portada de ${book.title}`} loading="lazy" />
      ) : (
        <div className="cover-placeholder">
          <span>BOOK<br />TRACKER</span>
          <i aria-hidden="true">✳</i>
        </div>
      )}
    </div>
  )
}

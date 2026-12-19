from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.exceptions.books import (
    BookAlreadyInLibraryError,
    LibraryEntryNotFoundError,
)
from app.models.author import Author
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.user import User
from app.schemas.books import (
    AddLibraryBookRequest,
    BookResponse,
    LibraryEntryResponse,
    UpdateReadingStatusRequest,
)


class LibraryService:
    def list_entries(self, db: Session, user: User) -> list[LibraryEntryResponse]:
        statement = (
            select(Library)
            .options(_entry_load_options())
            .where(Library.user_id == user.id)
            .order_by(Library.added_at.desc(), Library.id.desc())
        )
        return [_to_response(entry) for entry in db.scalars(statement).all()]

    def add_book(
        self,
        db: Session,
        user: User,
        request: AddLibraryBookRequest,
    ) -> LibraryEntryResponse:
        api_id = f"openlibrary:{request.open_library_id}"
        book = db.scalar(select(Book).where(Book.api_id == api_id))

        if book is None:
            book = Book(
                api_id=api_id,
                source="openlibrary",
                title=request.title,
                publication_year=request.publication_year,
                cover_url=request.cover_url,
                isbn=request.isbn,
                language=request.language,
                total_pages=request.total_pages,
            )
            try:
                with db.begin_nested():
                    db.add(book)
                    db.flush()
            except IntegrityError:
                book = db.scalar(select(Book).where(Book.api_id == api_id))
                if book is None:
                    raise
            else:
                self._add_authors(db, book, request.author_names)

        existing_entry = db.scalar(
            select(Library).where(
                Library.user_id == user.id,
                Library.book_id == book.id,
            )
        )
        if existing_entry is not None:
            raise BookAlreadyInLibraryError

        entry = Library(user_id=user.id, book_id=book.id, status=request.status)
        db.add(entry)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            duplicate_entry = db.scalar(
                select(Library).where(
                    Library.user_id == user.id,
                    Library.book_id == book.id,
                )
            )
            if duplicate_entry is None:
                raise
            raise BookAlreadyInLibraryError from exc
        return self._get_entry_response(db, user.id, entry.id)

    def update_status(
        self,
        db: Session,
        user: User,
        entry_id: int,
        request: UpdateReadingStatusRequest,
    ) -> LibraryEntryResponse:
        entry = self._get_entry(db, user.id, entry_id)
        if entry is None:
            raise LibraryEntryNotFoundError

        entry.status = request.status
        db.commit()
        return self._get_entry_response(db, user.id, entry.id)

    def remove_entry(self, db: Session, user: User, entry_id: int) -> None:
        entry = db.scalar(
            select(Library).where(
                Library.id == entry_id,
                Library.user_id == user.id,
            )
        )
        if entry is None:
            raise LibraryEntryNotFoundError

        db.delete(entry)
        db.commit()

    def _add_authors(
        self,
        db: Session,
        book: Book,
        author_names: list[str],
    ) -> None:
        for name in dict.fromkeys(author_names):
            author = db.scalar(select(Author).where(Author.name == name))
            if author is None:
                author = Author(name=name)
                db.add(author)
                db.flush()
            db.add(BookAuthor(book_id=book.id, author_id=author.id))

    def _get_entry(
        self,
        db: Session,
        user_id: int,
        entry_id: int,
    ) -> Library | None:
        return db.scalar(
            select(Library)
            .options(_entry_load_options())
            .where(Library.id == entry_id, Library.user_id == user_id)
        )

    def _get_entry_response(
        self,
        db: Session,
        user_id: int,
        entry_id: int,
    ) -> LibraryEntryResponse:
        entry = self._get_entry(db, user_id, entry_id)
        if entry is None:
            raise LibraryEntryNotFoundError
        return _to_response(entry)


def _entry_load_options():
    return joinedload(Library.book).selectinload(Book.book_authors).joinedload(
        BookAuthor.author
    )


def _to_response(entry: Library) -> LibraryEntryResponse:
    book = entry.book
    return LibraryEntryResponse(
        id=entry.id,
        status=entry.status,
        rating=entry.rating,
        current_page=entry.current_page,
        re_read_count=entry.re_read_count,
        added_at=entry.added_at,
        book=BookResponse(
            id=book.id,
            open_library_id=(
                book.api_id.removeprefix("openlibrary:")
                if book.api_id is not None
                else None
            ),
            title=book.title,
            author_names=[
                book_author.author.name for book_author in book.book_authors
            ],
            publication_year=book.publication_year,
            cover_url=book.cover_url,
            isbn=book.isbn,
            language=book.language,
            total_pages=book.total_pages,
        ),
    )

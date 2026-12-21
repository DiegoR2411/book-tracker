from collections.abc import Callable
from datetime import date, datetime, timezone

from sqlalchemy import Float, and_, case, cast, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.enums.reading_status import ReadingStatus
from app.exceptions.books import (
    BookAlreadyInLibraryError,
    BookCatalogTimeoutError,
    BookCatalogUnavailableError,
    BookNotFinishedForRereadError,
    CatalogBookNotFoundError,
    LibraryEntryNotFoundError,
    ReadingDatesInconsistentError,
    ReadingProgressOutOfRangeError,
    TotalPagesRequiredError,
)
from app.integrations.book_enrichment import (
    GoogleMetadataFetcher,
    WikipediaMetadataFetcher,
    needs_enrichment,
)
from app.integrations.google_books import fetch_google_book_metadata
from app.integrations.open_library import (
    WorkDetails,
    find_sibling_work_pages,
    get_work_details,
)
from app.integrations.wikipedia import fetch_wikipedia_book_metadata
from app.models.author import Author
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.review import Review
from app.models.shelf import LibraryShelf
from app.models.user import User
from app.schemas.books import BookResponse, OpenLibraryBook
from app.schemas.library import (
    LibraryBookDetailResponse,
    LibraryCountsResponse,
    LibraryEntryResponse,
    LibraryPageResponse,
    LibrarySortOption,
    UpdateReadingDatesRequest,
    UpdateReadingStatusRequest,
)
from app.schemas.reviews import ReviewResponse
from app.schemas.shelves import ReadingNoteResponse, ShelfTagResponse


class LibraryService:
    def list_entries(
        self,
        db: Session,
        user: User,
        status: ReadingStatus | None = None,
        re_read: bool | None = None,
        shelf_id: int | None = None,
        query: str | None = None,
        sort: LibrarySortOption = "recent",
        limit: int | None = None,
        offset: int = 0,
    ) -> list[LibraryEntryResponse]:
        statement = self._build_filtered_library_query(
            user=user,
            status=status,
            re_read=re_read,
            shelf_id=shelf_id,
            query=query,
            sort=sort,
        ).options(*_entry_load_options())
        if offset > 0:
            statement = statement.offset(offset)
        if limit is not None:
            statement = statement.limit(limit)
        return [_to_response(entry) for entry in db.scalars(statement).all()]

    def list_entries_page(
        self,
        db: Session,
        user: User,
        status: ReadingStatus | None = None,
        re_read: bool | None = None,
        shelf_id: int | None = None,
        query: str | None = None,
        sort: LibrarySortOption = "recent",
        limit: int = 12,
        offset: int = 0,
    ) -> LibraryPageResponse:
        filtered = self._build_filtered_library_query(
            user=user,
            status=status,
            re_read=re_read,
            shelf_id=shelf_id,
            query=query,
            sort=sort,
        )
        total = int(
            db.scalar(
                select(func.count()).select_from(
                    filtered.order_by(None).subquery()
                )
            )
            or 0
        )
        entries = db.scalars(
            filtered.options(*_entry_load_options()).offset(offset).limit(limit)
        ).all()

        counts = self._compute_library_counts(db, user.id)
        owned_rows = db.execute(
            select(Library.id, Book.api_id)
            .join(Book, Book.id == Library.book_id)
            .where(Library.user_id == user.id, Book.api_id.is_not(None))
        ).all()
        owned_open_library_ids = {
            api_id.removeprefix("openlibrary:"): entry_id
            for entry_id, api_id in owned_rows
            if api_id is not None
        }

        return LibraryPageResponse(
            items=[_to_response(entry) for entry in entries],
            total=total,
            limit=limit,
            offset=offset,
            counts=counts,
            owned_open_library_ids=owned_open_library_ids,
        )

    def _build_filtered_library_query(
        self,
        *,
        user: User,
        status: ReadingStatus | None,
        re_read: bool | None,
        shelf_id: int | None,
        query: str | None,
        sort: LibrarySortOption,
    ):
        statement = (
            select(Library)
            .join(Book, Book.id == Library.book_id)
            .where(Library.user_id == user.id)
        )
        if status is not None:
            statement = statement.where(Library.status == status)
        if re_read is True:
            statement = statement.where(Library.re_read_count > 0)
        elif re_read is False:
            statement = statement.where(Library.re_read_count == 0)
        if shelf_id is not None:
            statement = statement.join(
                LibraryShelf,
                LibraryShelf.library_id == Library.id,
            ).where(LibraryShelf.shelf_id == shelf_id)

        cleaned_query = query.strip().lower() if query else ""
        if cleaned_query:
            escaped = (
                cleaned_query.replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_")
            )
            pattern = f"%{escaped}%"
            author_match = (
                select(BookAuthor.book_id)
                .join(Author, Author.id == BookAuthor.author_id)
                .where(func.lower(Author.name).like(pattern, escape="\\"))
            )
            statement = statement.where(
                or_(
                    func.lower(Book.title).like(pattern, escape="\\"),
                    Book.id.in_(author_match),
                )
            )

        if sort == "title":
            statement = statement.order_by(
                func.lower(Book.title).asc(),
                Library.id.desc(),
            )
        elif sort == "author":
            primary_author = (
                select(func.min(func.lower(Author.name)))
                .join(BookAuthor, BookAuthor.author_id == Author.id)
                .where(BookAuthor.book_id == Book.id)
                .correlate(Book)
                .scalar_subquery()
            )
            statement = statement.order_by(
                func.coalesce(primary_author, "zzz").asc(),
                func.lower(Book.title).asc(),
                Library.id.desc(),
            )
        elif sort == "progress":
            progress_ratio = case(
                (Library.status == ReadingStatus.FINISHED, 1.0),
                (
                    and_(Book.total_pages.is_not(None), Book.total_pages > 0),
                    cast(Library.current_page, Float) / Book.total_pages,
                ),
                else_=-1.0,
            )
            statement = statement.order_by(
                progress_ratio.desc(),
                Library.current_page.desc(),
                Library.id.desc(),
            )
        elif sort == "rating":
            own_rating = (
                select(Review.rating)
                .where(
                    Review.book_id == Book.id,
                    Review.user_id == user.id,
                    Review.rating.is_not(None),
                )
                .correlate(Book)
                .scalar_subquery()
            )
            avg_rating = (
                select(func.avg(Review.rating))
                .where(
                    Review.book_id == Book.id,
                    Review.rating.is_not(None),
                )
                .correlate(Book)
                .scalar_subquery()
            )
            statement = statement.order_by(
                func.coalesce(own_rating, avg_rating, -1.0).desc(),
                Library.id.desc(),
            )
        elif sort == "year":
            statement = statement.order_by(
                func.coalesce(Book.publication_year, -9999).desc(),
                Library.id.desc(),
            )
        else:
            statement = statement.order_by(
                Library.added_at.desc(),
                Library.id.desc(),
            )

        return statement

    def _compute_library_counts(
        self,
        db: Session,
        user_id: int,
    ) -> LibraryCountsResponse:
        current_year = datetime.now(timezone.utc).year
        year_start = date(current_year, 1, 1)
        year_end = date(current_year, 12, 31)

        rows = db.execute(
            select(
                Library.status,
                Library.current_page,
                Library.re_read_count,
                Library.finish_date,
            ).where(Library.user_id == user_id)
        ).all()

        status_counts = {status: 0 for status in ReadingStatus}
        rereads = 0
        total_pages_read = 0
        finished_this_year = 0

        for entry_status, current_page, re_read_count, finish_date in rows:
            status_counts[entry_status] += 1
            total_pages_read += current_page
            if re_read_count > 0:
                rereads += 1
            if (
                entry_status == ReadingStatus.FINISHED
                and finish_date is not None
                and year_start <= finish_date <= year_end
            ):
                finished_this_year += 1

        return LibraryCountsResponse(
            total=len(rows),
            want_to_read=status_counts[ReadingStatus.WANT_TO_READ],
            reading=status_counts[ReadingStatus.READING],
            finished=status_counts[ReadingStatus.FINISHED],
            on_hold=status_counts[ReadingStatus.ON_HOLD],
            dropped=status_counts[ReadingStatus.DROPPED],
            rereads=rereads,
            total_pages_read=total_pages_read,
            finished_this_year=finished_this_year,
        )

    def get_entry_detail(
        self,
        db: Session,
        user: User,
        entry_id: int,
    ) -> LibraryBookDetailResponse:
        statement = (
            select(Library)
            .options(
                *_entry_load_options(),
                selectinload(Library.notes),
                joinedload(Library.book)
                .selectinload(Book.reviews)
                .joinedload(Review.user),
            )
            .where(Library.id == entry_id, Library.user_id == user.id)
        )
        entry = db.scalar(statement)
        if entry is None:
            raise LibraryEntryNotFoundError

        return LibraryBookDetailResponse(
            **_to_response(entry).model_dump(),
            reviews=[
                ReviewResponse(
                    id=review.id,
                    user_id=review.user_id,
                    username=review.user.username,
                    book_id=review.book_id,
                    rating=review.rating,
                    content=review.content,
                    contains_spoilers=review.contains_spoilers,
                    created_at=review.created_at,
                    updated_at=review.updated_at,
                )
                for review in sorted(
                    entry.book.reviews,
                    key=lambda review: (review.created_at, review.id),
                    reverse=True,
                )
            ],
            notes=[
                ReadingNoteResponse(
                    id=note.id,
                    library_id=note.library_id,
                    content=note.content,
                    page_number=note.page_number,
                    is_quote=note.is_quote,
                    created_at=note.created_at,
                    updated_at=note.updated_at,
                )
                for note in sorted(
                    entry.notes,
                    key=lambda note: (note.created_at, note.id),
                    reverse=True,
                )
            ],
        )

    def add_open_library_book(
        self,
        db: Session,
        user: User,
        open_library_id: str,
        fetch_book: Callable[[str], OpenLibraryBook],
        status: ReadingStatus = ReadingStatus.WANT_TO_READ,
        total_pages: int | None = None,
    ) -> LibraryEntryResponse:
        api_id = f"openlibrary:{open_library_id}"
        book = db.scalar(select(Book).where(Book.api_id == api_id))
        if book is not None:
            if book.total_pages is None and total_pages is not None:
                book.total_pages = total_pages
            return self._add_book_entry(db, user, book, status=status)

        return self.add_book(
            db,
            user,
            fetch_book(open_library_id),
            status=status,
            total_pages=total_pages,
        )

    def add_book(
        self,
        db: Session,
        user: User,
        book_data: OpenLibraryBook,
        status: ReadingStatus = ReadingStatus.WANT_TO_READ,
        total_pages: int | None = None,
    ) -> LibraryEntryResponse:
        api_id = f"openlibrary:{book_data.open_library_id}"
        book = db.scalar(select(Book).where(Book.api_id == api_id))

        if book is None:
            book = Book(
                api_id=api_id,
                source="openlibrary",
                title=book_data.title,
                description=book_data.description,
                publication_year=book_data.publication_year,
                cover_url=book_data.cover_url,
                isbn=book_data.isbn,
                language=book_data.language,
                total_pages=book_data.total_pages or total_pages,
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
                self._add_authors(db, book, book_data.author_names)
        elif book.total_pages is None and total_pages is not None:
            book.total_pages = total_pages

        return self._add_book_entry(db, user, book, status=status)

    def _add_book_entry(
        self,
        db: Session,
        user: User,
        book: Book,
        status: ReadingStatus = ReadingStatus.WANT_TO_READ,
    ) -> LibraryEntryResponse:
        existing_entry = db.scalar(
            select(Library).where(
                Library.user_id == user.id,
                Library.book_id == book.id,
            )
        )
        if existing_entry is not None:
            raise BookAlreadyInLibraryError

        today = datetime.now(timezone.utc).date()
        start_date = today if status == ReadingStatus.READING else None
        finish_date = today if status == ReadingStatus.FINISHED else None
        current_page = (
            book.total_pages
            if status == ReadingStatus.FINISHED and book.total_pages is not None
            else 0
        )

        entry = Library(
            user_id=user.id,
            book_id=book.id,
            status=status,
            current_page=current_page,
            start_date=start_date,
            finish_date=finish_date,
        )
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

        now = datetime.now(timezone.utc)
        today = now.date()
        previous_status = entry.status
        if request.status == ReadingStatus.WANT_TO_READ:
            entry.start_date = None
            entry.finish_date = None
            entry.current_page = 0
        elif request.status == ReadingStatus.READING:
            if previous_status in {
                ReadingStatus.WANT_TO_READ,
                ReadingStatus.DROPPED,
                ReadingStatus.FINISHED,
            }:
                entry.start_date = today
                entry.finish_date = None
                if previous_status == ReadingStatus.FINISHED:
                    entry.re_read_count += 1
                    entry.current_page = 0
            elif entry.start_date is None:
                entry.start_date = today
            entry.finish_date = None
        elif request.status == ReadingStatus.FINISHED:
            if previous_status != ReadingStatus.FINISHED or entry.finish_date is None:
                entry.finish_date = today
            if entry.book.total_pages is not None:
                entry.current_page = entry.book.total_pages
        else:
            entry.finish_date = None

        entry.status = request.status
        db.commit()
        return self._get_entry_response(db, user.id, entry.id)

    def start_reread(
        self,
        db: Session,
        user: User,
        entry_id: int,
    ) -> LibraryEntryResponse:
        entry = self._get_entry(db, user.id, entry_id)
        if entry is None:
            raise LibraryEntryNotFoundError
        if entry.status != ReadingStatus.FINISHED:
            raise BookNotFinishedForRereadError

        today = datetime.now(timezone.utc).date()
        entry.status = ReadingStatus.READING
        entry.re_read_count += 1
        entry.current_page = 0
        entry.start_date = today
        entry.finish_date = None
        db.commit()
        return self._get_entry_response(db, user.id, entry.id)

    def update_dates(
        self,
        db: Session,
        user: User,
        entry_id: int,
        request: UpdateReadingDatesRequest,
    ) -> LibraryEntryResponse:
        entry = self._get_entry(db, user.id, entry_id)
        if entry is None:
            raise LibraryEntryNotFoundError

        if not _dates_match_status(
            entry.status,
            request.start_date,
            request.finish_date,
        ):
            raise ReadingDatesInconsistentError

        entry.start_date = request.start_date
        entry.finish_date = request.finish_date
        db.commit()
        return self._get_entry_response(db, user.id, entry.id)

    def update_progress(
        self,
        db: Session,
        user: User,
        entry_id: int,
        current_page: int,
        total_pages: int | None = None,
    ) -> LibraryEntryResponse:
        entry = self._get_entry(db, user.id, entry_id)
        if entry is None:
            raise LibraryEntryNotFoundError

        effective_total = entry.book.total_pages
        if effective_total is None and total_pages is not None:
            effective_total = total_pages

        if effective_total is None and current_page > 0:
            raise TotalPagesRequiredError
        if effective_total is not None and current_page > effective_total:
            raise ReadingProgressOutOfRangeError

        if entry.book.total_pages is None and total_pages is not None:
            entry.book.total_pages = total_pages

        today = datetime.now(timezone.utc).date()
        if entry.status == ReadingStatus.FINISHED:
            if (
                effective_total is not None
                and current_page == effective_total
            ):
                entry.current_page = current_page
            elif current_page != entry.current_page:
                entry.status = ReadingStatus.READING
                entry.re_read_count += 1
                entry.finish_date = None
                entry.start_date = today
                entry.current_page = current_page
        else:
            if current_page > 0 and entry.status in {
                ReadingStatus.WANT_TO_READ,
                ReadingStatus.DROPPED,
            }:
                entry.start_date = today
                entry.finish_date = None
                entry.status = ReadingStatus.READING
            elif current_page > 0 and entry.status == ReadingStatus.ON_HOLD:
                if entry.start_date is None:
                    entry.start_date = today
                entry.finish_date = None
                entry.status = ReadingStatus.READING
            elif current_page > 0 and entry.start_date is None:
                entry.start_date = today
                entry.status = ReadingStatus.READING
            entry.current_page = current_page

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

    def enrich_entry(
        self,
        db: Session,
        user: User,
        entry_id: int,
        fetch_work_details: Callable[..., WorkDetails] = get_work_details,
        fetch_fallback: GoogleMetadataFetcher = fetch_google_book_metadata,
        fetch_wikipedia: WikipediaMetadataFetcher = fetch_wikipedia_book_metadata,
        fetch_sibling_pages: Callable[[str, list[str] | None], int | None] = find_sibling_work_pages,
    ) -> LibraryBookDetailResponse:
        entry = self._get_entry(db, user.id, entry_id)
        if entry is None:
            raise LibraryEntryNotFoundError

        self.enrich_catalog_book(
            db,
            entry.book,
            fetch_work_details=fetch_work_details,
            fetch_fallback=fetch_fallback,
            fetch_wikipedia=fetch_wikipedia,
            fetch_sibling_pages=fetch_sibling_pages,
        )
        if (
            entry.status == ReadingStatus.FINISHED
            and entry.book.total_pages is not None
            and entry.current_page < entry.book.total_pages
        ):
            entry.current_page = entry.book.total_pages
            db.commit()
        return self.get_entry_detail(db, user, entry_id)

    def enrich_catalog_book(
        self,
        db: Session,
        book: Book,
        fetch_work_details: Callable[..., WorkDetails] = get_work_details,
        fetch_fallback: GoogleMetadataFetcher = fetch_google_book_metadata,
        fetch_wikipedia: WikipediaMetadataFetcher = fetch_wikipedia_book_metadata,
        fetch_sibling_pages: Callable[[str, list[str] | None], int | None] = find_sibling_work_pages,
    ) -> list[str]:
        author_names = [link.author.name for link in book.book_authors]
        subjects: list[str] = []
        changed = False

        open_library_id = (
            book.api_id.removeprefix("openlibrary:")
            if book.api_id and book.api_id.startswith("openlibrary:")
            else None
        )
        if open_library_id is not None:
            try:
                details = fetch_work_details(
                    open_library_id,
                    not author_names,
                    book.total_pages is None,
                )
                subjects = list(details.subjects)
                if not book.description and details.description:
                    book.description = details.description
                    changed = True
                if not author_names and details.author_names:
                    self._add_authors(db, book, details.author_names)
                    author_names = list(details.author_names)
                    changed = True
                if book.total_pages is None and details.total_pages is not None:
                    book.total_pages = details.total_pages
                    changed = True
            except (
                BookCatalogTimeoutError,
                BookCatalogUnavailableError,
                CatalogBookNotFoundError,
            ):
                pass

        if needs_enrichment(
            author_names=author_names,
            description=book.description,
            publication_year=book.publication_year,
            cover_url=book.cover_url,
            isbn=book.isbn,
            total_pages=book.total_pages,
        ):
            fallback = fetch_fallback(book.title, author_names or None, book.isbn)
            if fallback is not None:
                if not author_names and fallback.author_names:
                    self._add_authors(db, book, fallback.author_names)
                    author_names = list(fallback.author_names)
                    changed = True
                if not book.description and fallback.description:
                    book.description = fallback.description
                    changed = True
                if book.publication_year is None and fallback.publication_year is not None:
                    book.publication_year = fallback.publication_year
                    changed = True
                if book.cover_url is None and fallback.cover_url is not None:
                    book.cover_url = fallback.cover_url
                    changed = True
                if book.isbn is None and fallback.isbn is not None:
                    book.isbn = fallback.isbn
                    changed = True
                if book.language is None and fallback.language is not None:
                    book.language = fallback.language
                    changed = True
                if book.total_pages is None and fallback.total_pages is not None:
                    book.total_pages = fallback.total_pages
                    changed = True
                if not subjects and fallback.subjects:
                    subjects = list(fallback.subjects)

        if not book.description or not author_names:
            wiki = fetch_wikipedia(book.title, author_names or None, book.language)
            if wiki is not None:
                if not book.description and wiki.description:
                    book.description = wiki.description
                    changed = True
                if not author_names and wiki.author_names:
                    self._add_authors(db, book, wiki.author_names)
                    author_names = list(wiki.author_names)
                    changed = True

        if book.total_pages is None:
            sibling_pages = fetch_sibling_pages(book.title, author_names or None)
            if sibling_pages is not None:
                book.total_pages = sibling_pages
                changed = True

        if changed:
            db.commit()
            db.refresh(book)

        return subjects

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
                try:
                    with db.begin_nested():
                        db.add(author)
                        db.flush()
                except IntegrityError:
                    author = db.scalar(select(Author).where(Author.name == name))
                    if author is None:
                        raise
            db.add(BookAuthor(book_id=book.id, author_id=author.id))

    def _get_entry(
        self,
        db: Session,
        user_id: int,
        entry_id: int,
    ) -> Library | None:
        return db.scalar(
            select(Library)
            .options(*_entry_load_options())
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
    return (
        joinedload(Library.book)
        .selectinload(Book.book_authors)
        .joinedload(BookAuthor.author),
        joinedload(Library.book).selectinload(Book.reviews),
        selectinload(Library.shelf_links).joinedload(LibraryShelf.shelf),
    )


def _to_response(entry: Library) -> LibraryEntryResponse:
    book = entry.book
    ratings = [review.rating for review in book.reviews if review.rating is not None]
    average_rating = round(sum(ratings) / len(ratings), 1) if ratings else None
    user_rating = next(
        (
            review.rating
            for review in book.reviews
            if review.user_id == entry.user_id
        ),
        None,
    )
    shelves = sorted(
        (
            ShelfTagResponse(
                id=link.shelf.id,
                name=link.shelf.name,
                color=link.shelf.color,
            )
            for link in entry.shelf_links
            if link.shelf is not None
        ),
        key=lambda item: (item.name.lower(), item.id),
    )
    return LibraryEntryResponse(
        id=entry.id,
        status=entry.status,
        current_page=entry.current_page,
        re_read_count=entry.re_read_count,
        added_at=entry.added_at,
        start_date=entry.start_date,
        finish_date=entry.finish_date,
        user_rating=user_rating,
        shelves=shelves,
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
            description=book.description,
            publication_year=book.publication_year,
            cover_url=book.cover_url,
            isbn=book.isbn,
            language=book.language,
            total_pages=book.total_pages,
            average_rating=average_rating,
            review_count=len(book.reviews),
        ),
    )


def _dates_match_status(
    status: ReadingStatus,
    start_date: date | None,
    finish_date: date | None,
) -> bool:
    if status == ReadingStatus.WANT_TO_READ:
        return start_date is None and finish_date is None
    if status == ReadingStatus.READING:
        return start_date is not None and finish_date is None
    if status == ReadingStatus.FINISHED:
        return finish_date is not None
    return finish_date is None

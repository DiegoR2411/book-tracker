import csv
from datetime import date, datetime, timezone
import html
import io
import re

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.enums.reading_status import ReadingStatus
from app.models.author import Author
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.reading_note import ReadingNote
from app.models.review import Review
from app.models.shelf import LibraryShelf, Shelf
from app.models.user import User
from app.schemas.imports import (
    CsvImportErrorItem,
    CsvImportRequest,
    CsvImportSummaryResponse,
)

MAX_IMPORT_ROWS = 2000
MAX_REPORTED_ERRORS = 20
DEFAULT_SHELF_PALETTE = [
    "#2c528c",
    "#1f6b3e",
    "#56428c",
    "#9c4a2d",
    "#187070",
    "#a66a12",
]
RESERVED_EXCLUSIVE_SHELVES = {
    "read",
    "currently-reading",
    "to-read",
    "want-to-read",
    "want_to_read",
    "reading",
    "finished",
    "on-hold",
    "on_hold",
    "did-not-finish",
    "dnf",
    "dropped",
}
HTML_BR_PATTERN = re.compile(r"<br\s*/?>", re.IGNORECASE)
HTML_TAG_PATTERN = re.compile(r"<[^>]+>")


class LibraryImportService:
    def import_csv(
        self,
        db: Session,
        user: User,
        payload: CsvImportRequest,
    ) -> CsvImportSummaryResponse:
        raw_text = payload.csv_content.lstrip("\ufeff")
        reader = csv.DictReader(io.StringIO(raw_text))

        if not reader.fieldnames:
            return CsvImportSummaryResponse(
                imported=0,
                skipped_duplicates=0,
                skipped_invalid=1,
                shelves_created=0,
                reviews_imported=0,
                notes_imported=0,
                errors=[
                    CsvImportErrorItem(
                        row=1,
                        title=None,
                        reason="CSV file is empty or missing a header row",
                    )
                ],
            )

        normalized_headers = {
            _normalize_header(field) for field in reader.fieldnames if field
        }
        if "title" not in normalized_headers:
            return CsvImportSummaryResponse(
                imported=0,
                skipped_duplicates=0,
                skipped_invalid=1,
                shelves_created=0,
                reviews_imported=0,
                notes_imported=0,
                errors=[
                    CsvImportErrorItem(
                        row=1,
                        title=None,
                        reason="CSV header must include a 'Title' column",
                    )
                ],
            )

        is_goodreads = (
            "exclusive shelf" in normalized_headers
            or "bookshelves" in normalized_headers
            or "my rating" in normalized_headers
        )
        source_label = "goodreads" if is_goodreads else "csv_import"

        today = datetime.now(timezone.utc).date()

        existing_book_ids = set(
            db.scalars(
                select(Library.book_id).where(Library.user_id == user.id)
            ).all()
        )
        existing_review_book_ids = set(
            db.scalars(
                select(Review.book_id).where(Review.user_id == user.id)
            ).all()
        )
        shelves_by_lower_name: dict[str, Shelf] = {
            shelf.name.lower(): shelf
            for shelf in db.scalars(
                select(Shelf).where(Shelf.user_id == user.id)
            ).all()
        }
        authors_by_lower_name: dict[str, Author] = {
            author.name.lower(): author
            for author in db.scalars(select(Author)).all()
        }

        imported = 0
        skipped_duplicates = 0
        skipped_invalid = 0
        shelves_created = 0
        reviews_imported = 0
        notes_imported = 0
        errors: list[CsvImportErrorItem] = []

        for row_number, raw_row in enumerate(reader, start=2):
            if row_number - 1 > MAX_IMPORT_ROWS:
                if len(errors) < MAX_REPORTED_ERRORS:
                    errors.append(
                        CsvImportErrorItem(
                            row=row_number,
                            title=None,
                            reason=f"Import limit of {MAX_IMPORT_ROWS} rows reached",
                        )
                    )
                break

            row = {
                _normalize_header(key): (value or "").strip()
                for key, value in raw_row.items()
                if key is not None
            }
            if not any(row.values()):
                continue

            title = " ".join(row.get("title", "").split())[:255]
            if not title:
                skipped_invalid += 1
                if len(errors) < MAX_REPORTED_ERRORS:
                    errors.append(
                        CsvImportErrorItem(
                            row=row_number,
                            title=None,
                            reason="Missing book title",
                        )
                    )
                continue

            author_names = _parse_authors(row)
            isbn = _clean_isbn(row.get("isbn13")) or _clean_isbn(row.get("isbn"))
            publication_year = _parse_year(
                row.get("original publication year")
                or row.get("year published")
                or row.get("publication year")
            )
            total_pages = _parse_positive_int(
                row.get("number of pages") or row.get("total pages"),
                max_value=100_000,
            )

            book = _find_or_create_book(
                db=db,
                title=title,
                author_names=author_names,
                isbn=isbn,
                publication_year=publication_year,
                total_pages=total_pages,
                source=source_label,
                authors_cache=authors_by_lower_name,
            )

            if book.id in existing_book_ids:
                skipped_duplicates += 1
                continue

            status = _parse_status(
                exclusive_shelf=row.get("exclusive shelf"),
                status_value=row.get("status"),
            )
            read_count = _parse_non_negative_int(row.get("read count"))
            explicit_rereads = _parse_non_negative_int(row.get("re-reads"))
            if explicit_rereads is not None:
                re_read_count = explicit_rereads
            elif read_count is not None and read_count > 1:
                re_read_count = read_count - 1
            else:
                re_read_count = 0

            finish_date = _parse_date(
                row.get("date read") or row.get("finish date"),
                today=today,
            )
            start_date = _parse_date(row.get("start date"), today=today)
            date_added = _parse_date(row.get("date added"), today=today)

            if status == ReadingStatus.FINISHED:
                if finish_date is None:
                    finish_date = date_added or today
                if start_date is not None and start_date > finish_date:
                    start_date = finish_date
                current_page = book.total_pages or 0
            elif status == ReadingStatus.READING:
                finish_date = None
                if start_date is None:
                    start_date = date_added or today
                raw_current = _parse_non_negative_int(row.get("current page")) or 0
                if book.total_pages is not None:
                    current_page = min(raw_current, book.total_pages)
                else:
                    current_page = 0
            elif status == ReadingStatus.WANT_TO_READ:
                start_date = None
                finish_date = None
                current_page = 0
            else:
                finish_date = None
                raw_current = _parse_non_negative_int(row.get("current page")) or 0
                current_page = (
                    min(raw_current, book.total_pages)
                    if book.total_pages is not None
                    else 0
                )

            entry = Library(
                user_id=user.id,
                book_id=book.id,
                status=status,
                current_page=current_page,
                re_read_count=re_read_count,
                start_date=start_date,
                finish_date=finish_date,
            )
            db.add(entry)
            db.flush()
            existing_book_ids.add(book.id)
            imported += 1

            # Import custom bookshelves
            if payload.import_shelves:
                custom_shelf_names = _parse_custom_shelves(
                    row.get("bookshelves"),
                    row.get("exclusive shelf"),
                )
                for shelf_name in custom_shelf_names:
                    shelf_key = shelf_name.lower()
                    shelf = shelves_by_lower_name.get(shelf_key)
                    if shelf is None:
                        color = DEFAULT_SHELF_PALETTE[
                            len(shelves_by_lower_name) % len(DEFAULT_SHELF_PALETTE)
                        ]
                        shelf = Shelf(
                            user_id=user.id,
                            name=shelf_name,
                            color=color,
                        )
                        db.add(shelf)
                        db.flush()
                        shelves_by_lower_name[shelf_key] = shelf
                        shelves_created += 1
                    db.add(LibraryShelf(library_id=entry.id, shelf_id=shelf.id))

            # Import rating / review
            if payload.import_reviews and book.id not in existing_review_book_ids:
                rating = _parse_rating(row.get("my rating") or row.get("rating"))
                review_text = _clean_html_text(row.get("my review"))
                if rating is not None or review_text:
                    db.add(
                        Review(
                            user_id=user.id,
                            book_id=book.id,
                            rating=rating,
                            content=review_text or None,
                            contains_spoilers=False,
                        )
                    )
                    existing_review_book_ids.add(book.id)
                    reviews_imported += 1

            # Import Goodreads private notes
            if payload.import_notes:
                private_note = _clean_html_text(row.get("private notes"))
                if private_note:
                    db.add(
                        ReadingNote(
                            user_id=user.id,
                            library_id=entry.id,
                            content=private_note[:4000],
                            page_number=None,
                            is_quote=False,
                        )
                    )
                    notes_imported += 1

        db.commit()

        return CsvImportSummaryResponse(
            imported=imported,
            skipped_duplicates=skipped_duplicates,
            skipped_invalid=skipped_invalid,
            shelves_created=shelves_created,
            reviews_imported=reviews_imported,
            notes_imported=notes_imported,
            errors=errors,
        )


def _normalize_header(value: str) -> str:
    return " ".join(value.strip().lower().split())


def _clean_isbn(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = value.strip().lstrip("=").strip('"').strip("'").strip()
    cleaned = re.sub(r"[^0-9Xx]", "", cleaned)
    if len(cleaned) in {10, 13}:
        return cleaned.upper()
    return None


def _clean_html_text(value: str | None) -> str | None:
    if not value:
        return None
    text = HTML_BR_PATTERN.sub("\n", value)
    text = HTML_TAG_PATTERN.sub("", text)
    text = html.unescape(text).strip()
    return text[:5000] if text else None


def _parse_authors(row: dict[str, str]) -> list[str]:
    names: list[str] = []
    seen: set[str] = set()

    primary = row.get("author") or ""
    additional = row.get("additional authors") or ""
    combined = row.get("authors") or ""

    candidates: list[str] = []
    if primary:
        candidates.append(primary)
    if additional:
        candidates.extend(additional.split(","))
    if not candidates and combined:
        candidates.extend(combined.split(";"))
        if len(candidates) == 1 and "," in combined:
            candidates = combined.split(",")

    for raw in candidates:
        cleaned = " ".join(raw.strip().split())[:150]
        if not cleaned:
            continue
        key = cleaned.lower()
        if key not in seen:
            seen.add(key)
            names.append(cleaned)
    return names


def _parse_positive_int(
    value: str | None,
    *,
    max_value: int = 100_000,
) -> int | None:
    if not value:
        return None
    try:
        parsed = int(value.strip())
    except ValueError:
        return None
    if 1 <= parsed <= max_value:
        return parsed
    return None


def _parse_non_negative_int(
    value: str | None,
    *,
    max_value: int = 100_000,
) -> int | None:
    if not value:
        return None
    try:
        parsed = int(value.strip())
    except ValueError:
        return None
    if 0 <= parsed <= max_value:
        return parsed
    return None


def _parse_year(value: str | None) -> int | None:
    if not value:
        return None
    try:
        parsed = int(value.strip())
    except ValueError:
        return None
    if 0 < parsed <= 2100:
        return parsed
    return None


def _parse_rating(value: str | None) -> int | None:
    if not value:
        return None
    try:
        parsed = int(float(value.strip()))
    except ValueError:
        return None
    if 1 <= parsed <= 5:
        return parsed
    return None


def _parse_date(value: str | None, *, today: date) -> date | None:
    if not value:
        return None
    cleaned = value.strip()
    for fmt in ("%Y/%m/%d", "%Y-%m-%d", "%m/%d/%Y"):
        try:
            parsed = datetime.strptime(cleaned, fmt).date()
            if parsed <= today:
                return parsed
            return None
        except ValueError:
            continue
    return None


def _parse_status(
    *,
    exclusive_shelf: str | None,
    status_value: str | None,
) -> ReadingStatus:
    raw = (exclusive_shelf or status_value or "").strip().lower()
    if raw in {"read", "finished", "terminado"}:
        return ReadingStatus.FINISHED
    if raw in {"currently-reading", "reading", "leyendo", "releyendo", "re-reading"}:
        return ReadingStatus.READING
    if raw in {"on-hold", "on_hold", "on hold", "en pausa"}:
        return ReadingStatus.ON_HOLD
    if raw in {"did-not-finish", "dnf", "dropped", "abandonado"}:
        return ReadingStatus.DROPPED
    return ReadingStatus.WANT_TO_READ


def _parse_custom_shelves(
    bookshelves: str | None,
    exclusive_shelf: str | None,
) -> list[str]:
    if not bookshelves:
        return []
    excluded = set(RESERVED_EXCLUSIVE_SHELVES)
    if exclusive_shelf:
        excluded.add(exclusive_shelf.strip().lower())

    names: list[str] = []
    seen: set[str] = set()
    for token in bookshelves.split(","):
        cleaned = " ".join(token.strip().split())[:50]
        if not cleaned:
            continue
        key = cleaned.lower()
        if key in excluded or key in seen:
            continue
        seen.add(key)
        names.append(cleaned)
    return names[:10]


def _find_or_create_book(
    *,
    db: Session,
    title: str,
    author_names: list[str],
    isbn: str | None,
    publication_year: int | None,
    total_pages: int | None,
    source: str,
    authors_cache: dict[str, Author],
) -> Book:
    if isbn is not None:
        by_isbn = db.scalar(select(Book).where(Book.isbn == isbn))
        if by_isbn is not None:
            if by_isbn.total_pages is None and total_pages is not None:
                by_isbn.total_pages = total_pages
            if by_isbn.publication_year is None and publication_year is not None:
                by_isbn.publication_year = publication_year
            return by_isbn

    candidates = db.scalars(
        select(Book)
        .options(selectinload(Book.book_authors).joinedload(BookAuthor.author))
        .where(func.lower(Book.title) == title.lower())
    ).all()
    if candidates:
        primary_author = author_names[0].lower() if author_names else None
        for candidate in candidates:
            candidate_authors = {
                link.author.name.lower() for link in candidate.book_authors
            }
            if primary_author is None or not candidate_authors or primary_author in candidate_authors:
                if candidate.total_pages is None and total_pages is not None:
                    candidate.total_pages = total_pages
                if candidate.isbn is None and isbn is not None:
                    candidate.isbn = isbn
                if candidate.publication_year is None and publication_year is not None:
                    candidate.publication_year = publication_year
                return candidate

    book = Book(
        api_id=None,
        source=source,
        title=title,
        isbn=isbn,
        publication_year=publication_year,
        total_pages=total_pages,
    )
    db.add(book)
    db.flush()

    for author_name in author_names:
        key = author_name.lower()
        author = authors_cache.get(key)
        if author is None:
            author = Author(name=author_name)
            db.add(author)
            db.flush()
            authors_cache[key] = author
        db.add(BookAuthor(book_id=book.id, author_id=author.id))

    return book

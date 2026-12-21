from collections.abc import Callable

from app.integrations.google_books import (
    GoogleBookMetadata,
    fetch_google_book_metadata,
)
from app.integrations.open_library import get_book_with_details
from app.integrations.wikipedia import (
    WikipediaBookMetadata,
    fetch_wikipedia_book_metadata,
)
from app.schemas.books import OpenLibraryBook

GoogleMetadataFetcher = Callable[
    [str, list[str] | None, str | None],
    GoogleBookMetadata | None,
]
WikipediaMetadataFetcher = Callable[
    [str, list[str] | None, str | None],
    WikipediaBookMetadata | None,
]


def needs_enrichment(
    *,
    author_names: list[str],
    description: str | None,
    publication_year: int | None,
    cover_url: str | None,
    isbn: str | None,
    total_pages: int | None,
) -> bool:
    return (
        not author_names
        or not description
        or publication_year is None
        or cover_url is None
        or isbn is None
        or total_pages is None
    )


def enrich_book(
    book: OpenLibraryBook,
    subjects: list[str] | None = None,
    fetch_fallback: GoogleMetadataFetcher = fetch_google_book_metadata,
    fetch_wikipedia: WikipediaMetadataFetcher = fetch_wikipedia_book_metadata,
) -> tuple[OpenLibraryBook, list[str]]:
    merged_subjects = list(subjects or [])
    if not needs_enrichment(
        author_names=book.author_names,
        description=book.description,
        publication_year=book.publication_year,
        cover_url=book.cover_url,
        isbn=book.isbn,
        total_pages=book.total_pages,
    ):
        return book, merged_subjects

    updates: dict[str, object] = {}

    fallback = fetch_fallback(book.title, book.author_names or None, book.isbn)
    if fallback is not None:
        if not book.author_names and fallback.author_names:
            updates["author_names"] = fallback.author_names
        if not book.description and fallback.description:
            updates["description"] = fallback.description
        if book.publication_year is None and fallback.publication_year is not None:
            updates["publication_year"] = fallback.publication_year
        if book.cover_url is None and fallback.cover_url is not None:
            updates["cover_url"] = fallback.cover_url
        if book.isbn is None and fallback.isbn is not None:
            updates["isbn"] = fallback.isbn
        if book.language is None and fallback.language is not None:
            updates["language"] = fallback.language
        if book.total_pages is None and fallback.total_pages is not None:
            updates["total_pages"] = fallback.total_pages
        if not merged_subjects and fallback.subjects:
            merged_subjects = list(fallback.subjects)

    current_authors = list(updates.get("author_names") or book.author_names)
    current_description = updates.get("description") or book.description

    if not current_description or not current_authors:
        wiki = fetch_wikipedia(
            book.title,
            current_authors or None,
            str(updates.get("language") or book.language or "") or None,
        )
        if wiki is not None:
            if not current_description and wiki.description:
                updates["description"] = wiki.description
            if not current_authors and wiki.author_names:
                updates["author_names"] = wiki.author_names

    enriched = book.model_copy(update=updates) if updates else book
    return enriched, merged_subjects


def get_enriched_open_library_book(
    open_library_id: str,
    fetch_fallback: GoogleMetadataFetcher = fetch_google_book_metadata,
    fetch_wikipedia: WikipediaMetadataFetcher = fetch_wikipedia_book_metadata,
) -> tuple[OpenLibraryBook, list[str]]:
    book, subjects = get_book_with_details(open_library_id)
    return enrich_book(
        book,
        subjects,
        fetch_fallback=fetch_fallback,
        fetch_wikipedia=fetch_wikipedia,
    )

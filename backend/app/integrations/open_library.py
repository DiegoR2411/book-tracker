from dataclasses import dataclass, field
import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.exceptions.books import (
    BookCatalogTimeoutError,
    BookCatalogUnavailableError,
    CatalogBookNotFoundError,
)
from app.schemas.books import OpenLibraryBook

SEARCH_URL = "https://openlibrary.org/search.json"
WORK_URL_TEMPLATE = "https://openlibrary.org/works/{open_library_id}.json"
AUTHOR_URL_TEMPLATE = "https://openlibrary.org/authors/{author_id}.json"
SEARCH_FIELDS = (
    "key,title,author_name,first_publish_year,cover_i,isbn,language,"
    "number_of_pages_median"
)
WORK_ID_PATTERN = re.compile(r"^/works/(OL[0-9]+W)$")
AUTHOR_ID_PATTERN = re.compile(r"^/authors/(OL[0-9]+A)$")
REQUEST_TIMEOUT_SECONDS = 5
MAX_RESPONSE_BYTES = 1_000_000
MAX_DESCRIPTION_CHARS = 5000
MAX_SUBJECTS = 8
MAX_RESOLVED_AUTHORS = 5
USER_AGENT = "BookTracker/0.1 (https://github.com/DiegoR2411/book-tracker)"


@dataclass(frozen=True)
class WorkDetails:
    description: str | None
    subjects: list[str]
    author_names: list[str] = field(default_factory=list)


def _fetch_json(url: str) -> dict:
    request = Request(url, headers={"User-Agent": USER_AGENT})

    try:
        with urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            response_body = response.read(MAX_RESPONSE_BYTES + 1)
    except HTTPError as exc:
        if exc.code == 404:
            raise CatalogBookNotFoundError from exc
        raise BookCatalogUnavailableError from exc
    except URLError as exc:
        if isinstance(exc.reason, TimeoutError):
            raise BookCatalogTimeoutError from exc
        raise BookCatalogUnavailableError from exc
    except TimeoutError as exc:
        raise BookCatalogTimeoutError from exc

    if len(response_body) > MAX_RESPONSE_BYTES:
        raise BookCatalogUnavailableError

    try:
        payload = json.loads(response_body)
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise BookCatalogUnavailableError from exc

    if not isinstance(payload, dict):
        raise BookCatalogUnavailableError

    return payload


def search_books(query: str, limit: int = 10) -> list[OpenLibraryBook]:
    url = f"{SEARCH_URL}?{urlencode({'q': query, 'fields': SEARCH_FIELDS, 'limit': limit})}"
    payload = _fetch_json(url)
    if not isinstance(payload.get("docs"), list):
        raise BookCatalogUnavailableError

    return [
        book
        for document in payload["docs"]
        if (book := _parse_document(document)) is not None
    ]


def get_book(open_library_id: str) -> OpenLibraryBook:
    books = search_books(f"key:/works/{open_library_id}", limit=1)
    if not books or books[0].open_library_id != open_library_id:
        raise CatalogBookNotFoundError
    return books[0]


def get_work_details(
    open_library_id: str,
    resolve_authors: bool = False,
) -> WorkDetails:
    url = WORK_URL_TEMPLATE.format(open_library_id=open_library_id)
    payload = _fetch_json(url)
    author_names = (
        _resolve_work_authors(payload.get("authors")) if resolve_authors else []
    )
    return WorkDetails(
        description=_parse_description(payload.get("description")),
        subjects=_parse_subjects(payload.get("subjects")),
        author_names=author_names,
    )


def get_book_with_details(open_library_id: str) -> tuple[OpenLibraryBook, list[str]]:
    book = get_book(open_library_id)
    try:
        details = get_work_details(
            open_library_id,
            resolve_authors=not book.author_names,
        )
    except (BookCatalogTimeoutError, BookCatalogUnavailableError, CatalogBookNotFoundError):
        return book, []

    updates: dict[str, object] = {}
    if details.description is not None:
        updates["description"] = details.description
    if not book.author_names and details.author_names:
        updates["author_names"] = details.author_names

    if not updates:
        return book, details.subjects

    return book.model_copy(update=updates), details.subjects


def _resolve_work_authors(raw_authors: object) -> list[str]:
    if not isinstance(raw_authors, list):
        return []

    names: list[str] = []
    seen: set[str] = set()
    for entry in raw_authors:
        if len(names) >= MAX_RESOLVED_AUTHORS:
            break
        if not isinstance(entry, dict):
            continue
        author_ref = entry.get("author")
        if not isinstance(author_ref, dict):
            continue
        author_key = author_ref.get("key")
        if not isinstance(author_key, str):
            continue
        match = AUTHOR_ID_PATTERN.fullmatch(author_key)
        if match is None:
            continue
        try:
            author_payload = _fetch_json(
                AUTHOR_URL_TEMPLATE.format(author_id=match.group(1))
            )
        except (
            BookCatalogTimeoutError,
            BookCatalogUnavailableError,
            CatalogBookNotFoundError,
        ):
            continue
        raw_name = author_payload.get("name")
        if isinstance(raw_name, str) and raw_name.strip():
            cleaned = raw_name.strip()[:255]
            if cleaned.lower() not in seen:
                seen.add(cleaned.lower())
                names.append(cleaned)
    return names


def _parse_description(raw: object) -> str | None:
    text: str | None = None
    if isinstance(raw, str):
        text = raw
    elif isinstance(raw, dict) and isinstance(raw.get("value"), str):
        text = raw["value"]

    if text is None:
        return None

    normalized = text.replace("\r\n", "\n").strip()
    if not normalized:
        return None

    if len(normalized) > MAX_DESCRIPTION_CHARS:
        normalized = normalized[: MAX_DESCRIPTION_CHARS - 1].rstrip() + "…"
    return normalized


def _parse_subjects(raw: object) -> list[str]:
    if not isinstance(raw, list):
        return []

    cleaned: list[str] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, str):
            continue
        subject = item.strip()
        if not subject or len(subject) > 48:
            continue
        if ":" in subject or "=" in subject or "--" in subject:
            continue
        lower = subject.lower()
        if lower in {"accessible book", "protected daisy", "in library", "lending library"}:
            continue
        if lower in seen:
            continue
        seen.add(lower)
        cleaned.append(subject)
        if len(cleaned) >= MAX_SUBJECTS:
            break
    return cleaned


def _parse_document(document: object) -> OpenLibraryBook | None:
    if not isinstance(document, dict):
        return None

    work_key = document.get("key")
    title = document.get("title")
    if not isinstance(work_key, str) or not isinstance(title, str):
        return None

    match = WORK_ID_PATTERN.fullmatch(work_key)
    title = title.strip()
    if match is None or not title:
        return None

    authors = document.get("author_name", [])
    author_names = (
        [
            author.strip()[:255]
            for author in authors
            if isinstance(author, str) and author.strip()
        ][:20]
        if isinstance(authors, list)
        else []
    )

    isbn_values = document.get("isbn", [])
    isbn = None
    if isinstance(isbn_values, list):
        isbn = next(
            (
                value.strip()
                for value in isbn_values
                if isinstance(value, str) and 0 < len(value.strip()) <= 20
            ),
            None,
        )

    languages = document.get("language", [])
    language = None
    if isinstance(languages, list):
        language = next(
            (
                value.rsplit("/", 1)[-1][:10]
                for value in languages
                if isinstance(value, str) and value
            ),
            None,
        )

    cover_id = document.get("cover_i")
    cover_url = (
        f"https://covers.openlibrary.org/b/id/{cover_id}-M.jpg"
        if isinstance(cover_id, int) and not isinstance(cover_id, bool) and cover_id > 0
        else None
    )

    publication_year = document.get("first_publish_year")
    if isinstance(publication_year, bool) or not isinstance(publication_year, int):
        publication_year = None

    total_pages = document.get("number_of_pages_median")
    if (
        isinstance(total_pages, bool)
        or not isinstance(total_pages, int)
        or not 1 <= total_pages <= 1_000_000
    ):
        total_pages = None

    return OpenLibraryBook(
        open_library_id=match.group(1),
        title=title[:255],
        author_names=author_names,
        publication_year=publication_year,
        cover_url=cover_url,
        isbn=isbn,
        language=language,
        total_pages=total_pages,
    )

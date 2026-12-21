from dataclasses import dataclass, field
import html
import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.core.config import settings
from app.integrations.wikipedia import normalize_search_title

GOOGLE_BOOKS_SEARCH_URL = "https://www.googleapis.com/books/v1/volumes"
REQUEST_TIMEOUT_SECONDS = 4
MAX_RESPONSE_BYTES = 1_000_000
MAX_DESCRIPTION_CHARS = 5000
MAX_SUBJECTS = 8
USER_AGENT = "BookTracker/0.1 (https://github.com/DiegoR2411/book-tracker)"
HTML_TAG_PATTERN = re.compile(r"<[^>]+>")
YEAR_PATTERN = re.compile(r"^([0-9]{4})")


@dataclass(frozen=True)
class GoogleBookMetadata:
    author_names: list[str] = field(default_factory=list)
    description: str | None = None
    publication_year: int | None = None
    cover_url: str | None = None
    isbn: str | None = None
    language: str | None = None
    total_pages: int | None = None
    subjects: list[str] = field(default_factory=list)


def fetch_google_book_metadata(
    title: str,
    author_names: list[str] | None = None,
    isbn: str | None = None,
) -> GoogleBookMetadata | None:
    queries: list[str] = []
    if isbn and isbn.strip():
        queries.append(f"isbn:{isbn.strip()}")

    cleaned_title = normalize_search_title(title)
    if cleaned_title:
        if author_names:
            first_author = author_names[0].strip()
            if first_author:
                queries.append(f'intitle:"{cleaned_title}" inauthor:"{first_author}"')
        queries.append(f'intitle:"{cleaned_title}"')

    for query in queries:
        items = _query_volumes(query)
        if not items:
            continue
        parsed = _pick_best_match(items, cleaned_title)
        if parsed is not None:
            return parsed

    return None


def _query_volumes(query: str) -> list[dict]:
    params: dict[str, object] = {"q": query, "maxResults": 5}
    if settings.google_books_api_key:
        params["key"] = settings.google_books_api_key
    url = f"{GOOGLE_BOOKS_SEARCH_URL}?{urlencode(params)}"
    request = Request(url, headers={"User-Agent": USER_AGENT})

    try:
        with urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            body = response.read(MAX_RESPONSE_BYTES + 1)
    except (HTTPError, URLError, TimeoutError, OSError):
        return []

    if len(body) > MAX_RESPONSE_BYTES:
        return []

    try:
        payload = json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return []

    if not isinstance(payload, dict) or not isinstance(payload.get("items"), list):
        return []

    return [item for item in payload["items"] if isinstance(item, dict)]


def _pick_best_match(items: list[dict], target_title: str) -> GoogleBookMetadata | None:
    target_lower = target_title.lower()
    best_score = -1
    best_metadata: GoogleBookMetadata | None = None

    for item in items:
        info = item.get("volumeInfo")
        if not isinstance(info, dict):
            continue

        metadata = _parse_volume_info(info)
        if metadata is None:
            continue

        score = 0
        raw_title = info.get("title")
        if isinstance(raw_title, str):
            item_title = raw_title.strip().lower()
            if item_title == target_lower:
                score += 6
            elif target_lower in item_title or item_title in target_lower:
                score += 3

        if metadata.author_names:
            score += 4
        if metadata.description:
            score += 4
        if metadata.total_pages:
            score += 2
        if metadata.cover_url:
            score += 2
        if metadata.isbn:
            score += 1

        if score > best_score:
            best_score = score
            best_metadata = metadata

    return best_metadata


def _parse_volume_info(info: dict) -> GoogleBookMetadata | None:
    raw_authors = info.get("authors")
    author_names = (
        [
            author.strip()[:255]
            for author in raw_authors
            if isinstance(author, str) and author.strip()
        ][:20]
        if isinstance(raw_authors, list)
        else []
    )

    description = _clean_description(info.get("description"))

    publication_year = None
    published_date = info.get("publishedDate")
    if isinstance(published_date, str):
        year_match = YEAR_PATTERN.match(published_date.strip())
        if year_match:
            publication_year = int(year_match.group(1))

    cover_url = None
    image_links = info.get("imageLinks")
    if isinstance(image_links, dict):
        raw_url = image_links.get("thumbnail") or image_links.get("smallThumbnail")
        if isinstance(raw_url, str) and raw_url.strip():
            candidate_url = raw_url.strip()
            if candidate_url.startswith("http://"):
                candidate_url = "https://" + candidate_url.removeprefix("http://")
            if candidate_url.startswith("https://") and len(candidate_url) <= 500:
                cover_url = candidate_url

    isbn = _extract_isbn(info.get("industryIdentifiers"))

    language = None
    raw_language = info.get("language")
    if isinstance(raw_language, str) and raw_language.strip():
        language = raw_language.strip()[:10]

    total_pages = info.get("pageCount")
    if (
        isinstance(total_pages, bool)
        or not isinstance(total_pages, int)
        or not 1 <= total_pages <= 1_000_000
    ):
        total_pages = None

    raw_categories = info.get("categories")
    subjects = (
        [
            category.strip()[:48]
            for category in raw_categories
            if isinstance(category, str) and category.strip()
        ][:MAX_SUBJECTS]
        if isinstance(raw_categories, list)
        else []
    )

    if not any(
        [
            author_names,
            description,
            publication_year,
            cover_url,
            isbn,
            language,
            total_pages,
            subjects,
        ]
    ):
        return None

    return GoogleBookMetadata(
        author_names=author_names,
        description=description,
        publication_year=publication_year,
        cover_url=cover_url,
        isbn=isbn,
        language=language,
        total_pages=total_pages,
        subjects=subjects,
    )


def _clean_description(raw: object) -> str | None:
    if not isinstance(raw, str):
        return None
    without_tags = HTML_TAG_PATTERN.sub(" ", raw)
    unescaped = html.unescape(without_tags).replace("\r\n", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in unescaped.split("\n")]
    normalized = "\n".join(line for line in lines if line).strip()
    if not normalized:
        return None
    if len(normalized) > MAX_DESCRIPTION_CHARS:
        normalized = normalized[: MAX_DESCRIPTION_CHARS - 1].rstrip() + "…"
    return normalized


def _extract_isbn(raw_identifiers: object) -> str | None:
    if not isinstance(raw_identifiers, list):
        return None

    isbn13 = None
    isbn10 = None
    for entry in raw_identifiers:
        if not isinstance(entry, dict):
            continue
        id_type = entry.get("type")
        identifier = entry.get("identifier")
        if not isinstance(identifier, str):
            continue
        cleaned = identifier.strip()
        if not 0 < len(cleaned) <= 20:
            continue
        if id_type == "ISBN_13" and isbn13 is None:
            isbn13 = cleaned
        elif id_type == "ISBN_10" and isbn10 is None:
            isbn10 = cleaned

    return isbn13 or isbn10

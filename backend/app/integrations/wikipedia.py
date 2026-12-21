from dataclasses import dataclass, field
import json
import re
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

REQUEST_TIMEOUT_SECONDS = 4
MAX_RESPONSE_BYTES = 500_000
MAX_DESCRIPTION_CHARS = 5000
USER_AGENT = "BookTracker/0.1 (https://github.com/DiegoR2411/book-tracker)"

TRAILING_YEAR_NOISE = re.compile(r"(?:\.\s*-\s*|\s+-\s+|\s*\()(?:\d{4})\)?\s*$")
BOOK_DESCRIPTION_KEYWORDS = (
    "novela",
    "libro",
    "obra",
    "cuento",
    "ensayo",
    "poema",
    "trilogía",
    "saga",
    "relato",
    "biografía",
    "autobiografía",
    "novel",
    "book",
    "novella",
    "short story",
    "essay",
    "poem",
    "memoir",
    "trilogy",
    "play",
    "series",
    "anthology",
)
AUTHOR_FROM_DESC_PATTERNS = (
    re.compile(r"\b(?:novela|libro|obra|cuento|ensayo|relato|poema)\s+de\s+([A-ZÁÉÍÓÚÑ][^\.,;\(\)]{2,60})$"),
    re.compile(r"\b(?:novel|book|novella|short story|essay|play|poem|memoir)\s+by\s+([A-Z][^\.,;\(\)]{2,60})$"),
)


@dataclass(frozen=True)
class WikipediaBookMetadata:
    description: str | None = None
    author_names: list[str] = field(default_factory=list)


def normalize_search_title(title: str) -> str:
    cleaned = TRAILING_YEAR_NOISE.sub("", title.strip()).strip(" .:-")
    return cleaned or title.strip()


def fetch_wikipedia_book_metadata(
    title: str,
    author_names: list[str] | None = None,
    language: str | None = None,
) -> WikipediaBookMetadata | None:
    cleaned_title = normalize_search_title(title)
    if not cleaned_title:
        return None

    lang_order = _language_order(language)
    author_surnames = _extract_surnames(author_names or [])

    for lang in lang_order:
        page_titles = _search_wikipedia_titles(lang, cleaned_title)
        for page_title in page_titles:
            summary = _fetch_summary(lang, page_title)
            if summary is None:
                continue
            parsed = _validate_book_summary(summary, author_surnames)
            if parsed is not None:
                return parsed

    return None


def _language_order(language: str | None) -> tuple[str, ...]:
    if language:
        lower = language.strip().lower()
        if lower.startswith("en"):
            return ("en", "es")
        if lower.startswith(("es", "sp")):
            return ("es", "en")
    return ("es", "en")


def _fold_accents(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).lower()


def _extract_surnames(author_names: list[str]) -> list[str]:
    surnames: list[str] = []
    for name in author_names:
        parts = [
            _fold_accents(part.strip(".,"))
            for part in name.split()
            if len(part.strip(".,")) >= 3
        ]
        if parts:
            surnames.append(parts[-1])
    return surnames


def _search_wikipedia_titles(lang: str, cleaned_title: str) -> list[str]:
    url = f"https://{lang}.wikipedia.org/w/api.php?" + urlencode(
        {
            "action": "query",
            "list": "search",
            "srsearch": f'intitle:"{cleaned_title}"',
            "srlimit": 4,
            "format": "json",
        }
    )
    payload = _fetch_json(url)
    if not isinstance(payload, dict):
        return []
    query = payload.get("query")
    if not isinstance(query, dict) or not isinstance(query.get("search"), list):
        return []
    return [
        hit["title"]
        for hit in query["search"]
        if isinstance(hit, dict) and isinstance(hit.get("title"), str)
    ]


def _fetch_summary(lang: str, page_title: str) -> dict | None:
    slug = quote(page_title.replace(" ", "_"), safe="")
    url = f"https://{lang}.wikipedia.org/api/rest_v1/page/summary/{slug}"
    payload = _fetch_json(url)
    return payload if isinstance(payload, dict) else None


def _fetch_json(url: str) -> object | None:
    request = Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            body = response.read(MAX_RESPONSE_BYTES + 1)
    except (HTTPError, URLError, TimeoutError, OSError):
        return None

    if len(body) > MAX_RESPONSE_BYTES:
        return None

    try:
        return json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None


def _validate_book_summary(
    summary: dict,
    author_surnames: list[str],
) -> WikipediaBookMetadata | None:
    if summary.get("type") == "disambiguation":
        return None

    short_desc = summary.get("description")
    extract = summary.get("extract")
    if not isinstance(short_desc, str) or not isinstance(extract, str):
        return None

    short_desc_clean = short_desc.strip()
    extract_clean = extract.replace("\r\n", "\n").strip()
    if not short_desc_clean or not extract_clean:
        return None

    desc_lower = short_desc_clean.lower()
    if not any(keyword in desc_lower for keyword in BOOK_DESCRIPTION_KEYWORDS):
        return None

    if author_surnames:
        combined = _fold_accents(f"{short_desc_clean} {extract_clean}")
        if not any(surname in combined for surname in author_surnames):
            return None

    if len(extract_clean) > MAX_DESCRIPTION_CHARS:
        extract_clean = extract_clean[: MAX_DESCRIPTION_CHARS - 1].rstrip() + "…"

    extracted_authors: list[str] = []
    for pattern in AUTHOR_FROM_DESC_PATTERNS:
        match = pattern.search(short_desc_clean)
        if match:
            candidate = match.group(1).strip()
            if candidate and not candidate[0].isdigit():
                extracted_authors.append(candidate)
                break

    return WikipediaBookMetadata(
        description=extract_clean,
        author_names=extracted_authors,
    )

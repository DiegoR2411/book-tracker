from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.enums.reading_status import ReadingStatus
from app.exceptions.books import (
    BookCatalogTimeoutError,
    BookCatalogUnavailableError,
)
from app.integrations.open_library import search_books
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.review import Review
from app.models.user import User
from app.schemas.books import OpenLibraryBook
from app.schemas.recommendations import (
    RecommendationItem,
    RecommendationSource,
    RecommendationsResponse,
)

MAX_AUTHOR_SEEDS = 2
MAX_TOTAL_SEEDS = 4
PER_SEED_LIMIT = 8
MAX_BOOKS_PER_AUTHOR = 3


@dataclass(frozen=True)
class _RecommendationSeed:
    query: str
    label: str
    reason: str
    source: RecommendationSource
    exclude_authors: frozenset[str] = frozenset()


class RecommendationService:
    def get_recommendations(
        self,
        db: Session,
        user: User,
        limit: int = 9,
        search_fn: Callable[[str, int], list[OpenLibraryBook]] = search_books,
    ) -> RecommendationsResponse:
        entries = db.scalars(
            select(Library)
            .options(
                joinedload(Library.book)
                .selectinload(Book.book_authors)
                .joinedload(BookAuthor.author)
            )
            .where(Library.user_id == user.id)
            .order_by(Library.updated_at.desc(), Library.id.desc())
        ).all()

        reviews = db.scalars(
            select(Review)
            .options(
                joinedload(Review.book)
                .selectinload(Book.book_authors)
                .joinedload(BookAuthor.author)
            )
            .where(Review.user_id == user.id)
            .order_by(Review.rating.desc().nullslast(), Review.created_at.desc())
        ).all()

        owned_ids: set[str] = set()
        owned_titles: set[str] = set()

        for entry in entries:
            if entry.book.api_id and entry.book.api_id.startswith("openlibrary:"):
                owned_ids.add(entry.book.api_id.removeprefix("openlibrary:"))
            owned_titles.add(entry.book.title.strip().lower())

        seeds = self._build_seeds(user, entries, reviews)

        buckets: list[list[RecommendationItem]] = []
        used_labels: list[str] = []
        last_error: Exception | None = None

        for seed in seeds:
            try:
                candidates = search_fn(seed.query, max(PER_SEED_LIMIT, limit))
            except (BookCatalogTimeoutError, BookCatalogUnavailableError) as exc:
                last_error = exc
                continue

            filtered: list[RecommendationItem] = []
            for candidate in candidates:
                if candidate.open_library_id in owned_ids:
                    continue
                if candidate.title.strip().lower() in owned_titles:
                    continue
                if seed.exclude_authors and any(
                    author.strip().lower() in seed.exclude_authors
                    for author in candidate.author_names
                ):
                    continue
                filtered.append(
                    RecommendationItem(
                        book=candidate,
                        reason=seed.reason,
                        source=seed.source,
                    )
                )

            if filtered:
                buckets.append(filtered)
                if seed.label not in used_labels:
                    used_labels.append(seed.label)

        if not buckets and last_error is not None:
            raise last_error

        recommendations = _interleave_unique(buckets, limit)
        return RecommendationsResponse(
            based_on=used_labels,
            recommendations=recommendations,
        )

    def _build_seeds(
        self,
        user: User,
        entries: list[Library],
        reviews: list[Review],
    ) -> list[_RecommendationSeed]:
        author_seeds: list[_RecommendationSeed] = []
        discovery_seeds: list[_RecommendationSeed] = []
        seen_authors: set[str] = set()

        # 1. Authors from highly rated reviews (4-5 stars)
        for review in reviews:
            if review.rating is None or review.rating < 4:
                continue
            for link in review.book.book_authors:
                name = link.author.name.strip()
                key = name.lower()
                if not name or key in seen_authors:
                    continue
                seen_authors.add(key)
                author_seeds.append(
                    _RecommendationSeed(
                        query=f'author:"{name}"',
                        label=name,
                        reason=f"Porque calificaste bien a {name}",
                        source="rated_author",
                    )
                )
                if len(author_seeds) >= MAX_AUTHOR_SEEDS:
                    break
            if len(author_seeds) >= MAX_AUTHOR_SEEDS:
                break

        # 2. Authors from most recently updated finished / reading / pending books
        if len(author_seeds) < MAX_AUTHOR_SEEDS:
            for entry in entries:
                if entry.status == ReadingStatus.DROPPED:
                    continue
                for link in entry.book.book_authors:
                    name = link.author.name.strip()
                    key = name.lower()
                    if not name or key in seen_authors:
                        continue
                    seen_authors.add(key)
                    author_seeds.append(
                        _RecommendationSeed(
                            query=f'author:"{name}"',
                            label=name,
                            reason=f"Más de {name}",
                            source="library_author",
                        )
                    )
                    if len(author_seeds) >= MAX_AUTHOR_SEEDS:
                        break
                if len(author_seeds) >= MAX_AUTHOR_SEEDS:
                    break

        seed_author_keys = frozenset(seen_authors)

        # 3. "For you" discovery seeds: favorite genre + general curated discovery
        if user.favorite_genre and user.favorite_genre.strip():
            genre = user.favorite_genre.strip()
            discovery_seeds.append(
                _RecommendationSeed(
                    query=f'subject:"{genre}"',
                    label=genre,
                    reason=f"Para ti · {genre}",
                    source="favorite_genre",
                    exclude_authors=seed_author_keys,
                )
            )

        if not discovery_seeds or len(author_seeds) + len(discovery_seeds) < 2:
            discovery_seeds.append(
                _RecommendationSeed(
                    query="subject:fiction",
                    label="Para ti",
                    reason="Para ti · descubrimiento",
                    source="popular",
                    exclude_authors=seed_author_keys,
                )
            )

        # Interleave author seeds and "for you" discovery seeds so the mix is balanced
        combined: list[_RecommendationSeed] = []
        max_len = max(len(author_seeds), len(discovery_seeds))
        for idx in range(max_len):
            if idx < len(author_seeds) and len(combined) < MAX_TOTAL_SEEDS:
                combined.append(author_seeds[idx])
            if idx < len(discovery_seeds) and len(combined) < MAX_TOTAL_SEEDS:
                combined.append(discovery_seeds[idx])

        return combined


def _interleave_unique(
    buckets: list[list[RecommendationItem]],
    limit: int,
) -> list[RecommendationItem]:
    results: list[RecommendationItem] = []
    seen_ids: set[str] = set()
    seen_titles: set[str] = set()
    author_counts: dict[str, int] = {}
    index = 0

    while len(results) < limit:
        progressed = False
        for bucket in buckets:
            if index >= len(bucket):
                continue
            progressed = True
            item = bucket[index]
            title_key = item.book.title.strip().lower()
            if (
                item.book.open_library_id in seen_ids
                or title_key in seen_titles
            ):
                continue

            primary_author = (
                item.book.author_names[0].strip().lower()
                if item.book.author_names
                else None
            )
            if (
                primary_author is not None
                and len(buckets) > 1
                and author_counts.get(primary_author, 0) >= MAX_BOOKS_PER_AUTHOR
            ):
                continue

            seen_ids.add(item.book.open_library_id)
            seen_titles.add(title_key)
            if primary_author is not None:
                author_counts[primary_author] = author_counts.get(primary_author, 0) + 1
            results.append(item)
            if len(results) >= limit:
                break
        if not progressed:
            break
        index += 1

    return results

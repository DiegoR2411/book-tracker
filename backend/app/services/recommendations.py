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

MAX_SEEDS = 3
PER_SEED_LIMIT = 8


@dataclass(frozen=True)
class _RecommendationSeed:
    query: str
    label: str
    reason: str
    source: RecommendationSource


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
        disliked_authors: set[str] = set()

        for entry in entries:
            if entry.book.api_id and entry.book.api_id.startswith("openlibrary:"):
                owned_ids.add(entry.book.api_id.removeprefix("openlibrary:"))
            owned_titles.add(entry.book.title.strip().lower())
            if entry.status == ReadingStatus.DROPPED:
                for link in entry.book.book_authors:
                    disliked_authors.add(link.author.name.strip().lower())

        for review in reviews:
            if review.rating is not None and review.rating <= 2:
                for link in review.book.book_authors:
                    disliked_authors.add(link.author.name.strip().lower())

        seeds = self._build_seeds(user, entries, reviews, disliked_authors)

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
        disliked_authors: set[str],
    ) -> list[_RecommendationSeed]:
        seeds: list[_RecommendationSeed] = []
        seen_authors: set[str] = set()

        # 1. Authors from highly rated reviews (4-5 stars)
        for review in reviews:
            if review.rating is None or review.rating < 4:
                continue
            for link in review.book.book_authors:
                name = link.author.name.strip()
                key = name.lower()
                if not name or key in seen_authors or key in disliked_authors:
                    continue
                seen_authors.add(key)
                seeds.append(
                    _RecommendationSeed(
                        query=f'author:"{name}"',
                        label=name,
                        reason=f"Porque calificaste bien a {name}",
                        source="rated_author",
                    )
                )
                if len(seeds) >= MAX_SEEDS:
                    return seeds

        # 2. User's favorite genre from profile
        if user.favorite_genre and user.favorite_genre.strip():
            genre = user.favorite_genre.strip()
            seeds.append(
                _RecommendationSeed(
                    query=f'subject:"{genre}"',
                    label=genre,
                    reason=f"Según tu género favorito: {genre}",
                    source="favorite_genre",
                )
            )
            if len(seeds) >= MAX_SEEDS:
                return seeds

        # 3. Authors from finished or currently reading books
        for entry in entries:
            if entry.status not in {ReadingStatus.FINISHED, ReadingStatus.READING}:
                continue
            for link in entry.book.book_authors:
                name = link.author.name.strip()
                key = name.lower()
                if not name or key in seen_authors or key in disliked_authors:
                    continue
                seen_authors.add(key)
                seeds.append(
                    _RecommendationSeed(
                        query=f'author:"{name}"',
                        label=name,
                        reason=f"Más de {name}",
                        source="library_author",
                    )
                )
                if len(seeds) >= MAX_SEEDS:
                    return seeds

        # 4. Fallback for new readers without library/profile signals
        if not seeds:
            seeds.append(
                _RecommendationSeed(
                    query="subject:fiction",
                    label="Lecturas populares",
                    reason="Popular para empezar tu biblioteca",
                    source="popular",
                )
            )

        return seeds


def _interleave_unique(
    buckets: list[list[RecommendationItem]],
    limit: int,
) -> list[RecommendationItem]:
    results: list[RecommendationItem] = []
    seen_ids: set[str] = set()
    seen_titles: set[str] = set()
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
            seen_ids.add(item.book.open_library_id)
            seen_titles.add(title_key)
            results.append(item)
            if len(results) >= limit:
                break
        if not progressed:
            break
        index += 1

    return results

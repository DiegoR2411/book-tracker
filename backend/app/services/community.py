from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.enums.reading_status import ReadingStatus
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.review import Review
from app.models.user import User
from app.schemas.community import (
    CommunityBookItem,
    CommunityOverviewResponse,
    CommunityReaderItem,
    CommunityReviewItem,
    CommunityStatsResponse,
)


class CommunityService:
    def get_overview(
        self,
        db: Session,
        limit: int = 6,
    ) -> CommunityOverviewResponse:
        stats = self._get_stats(db)
        top_rated_books = self._get_top_rated_books(db, limit)
        popular_books = self._get_popular_books(db, limit)
        recent_reviews = self._get_recent_reviews(db, limit)
        readers = self._get_public_readers(db, limit)

        return CommunityOverviewResponse(
            stats=stats,
            top_rated_books=top_rated_books,
            popular_books=popular_books,
            recent_reviews=recent_reviews,
            readers=readers,
        )

    def _get_stats(self, db: Session) -> CommunityStatsResponse:
        total_readers = (
            db.scalar(
                select(func.count(User.id)).where(User.is_public.is_(True))
            )
            or 0
        )
        total_books = db.scalar(select(func.count(Book.id))) or 0
        total_reviews = db.scalar(select(func.count(Review.id))) or 0
        currently_reading_now = (
            db.scalar(
                select(func.count(Library.id)).where(
                    Library.status == ReadingStatus.READING
                )
            )
            or 0
        )

        return CommunityStatsResponse(
            total_readers=int(total_readers),
            total_books=int(total_books),
            total_reviews=int(total_reviews),
            currently_reading_now=int(currently_reading_now),
        )

    def _get_top_rated_books(
        self,
        db: Session,
        limit: int,
    ) -> list[CommunityBookItem]:
        avg_expr = func.avg(Review.rating)
        count_expr = func.count(Review.id)

        ranked_ids = db.scalars(
            select(Review.book_id)
            .where(Review.rating.is_not(None))
            .group_by(Review.book_id)
            .order_by(avg_expr.desc(), count_expr.desc(), Review.book_id.desc())
            .limit(limit)
        ).all()

        return self._load_community_books_in_order(db, list(ranked_ids))

    def _get_popular_books(
        self,
        db: Session,
        limit: int,
    ) -> list[CommunityBookItem]:
        readers_expr = func.count(Library.id)
        ranked_ids = db.scalars(
            select(Library.book_id)
            .group_by(Library.book_id)
            .order_by(readers_expr.desc(), Library.book_id.desc())
            .limit(limit)
        ).all()

        return self._load_community_books_in_order(db, list(ranked_ids))

    def _load_community_books_in_order(
        self,
        db: Session,
        book_ids: list[int],
    ) -> list[CommunityBookItem]:
        if not book_ids:
            return []

        books = db.scalars(
            select(Book)
            .options(
                selectinload(Book.book_authors).joinedload(BookAuthor.author),
                selectinload(Book.reviews),
                selectinload(Book.library_entries),
            )
            .where(Book.id.in_(book_ids))
        ).all()
        by_id = {book.id: book for book in books}

        items: list[CommunityBookItem] = []
        for book_id in book_ids:
            book = by_id.get(book_id)
            if book is None:
                continue
            ratings = [
                review.rating
                for review in book.reviews
                if review.rating is not None
            ]
            average_rating = (
                round(sum(ratings) / len(ratings), 1) if ratings else None
            )
            items.append(
                CommunityBookItem(
                    book_id=book.id,
                    open_library_id=_extract_open_library_id(book.api_id),
                    title=book.title,
                    author_names=[
                        book_author.author.name
                        for book_author in book.book_authors
                    ],
                    cover_url=book.cover_url,
                    publication_year=book.publication_year,
                    total_pages=book.total_pages,
                    average_rating=average_rating,
                    review_count=len(book.reviews),
                    readers_count=len(book.library_entries),
                )
            )

        return items

    def _get_recent_reviews(
        self,
        db: Session,
        limit: int,
    ) -> list[CommunityReviewItem]:
        reviews = db.scalars(
            select(Review)
            .join(User, Review.user_id == User.id)
            .where(User.is_public.is_(True))
            .options(
                joinedload(Review.user),
                joinedload(Review.book)
                .selectinload(Book.book_authors)
                .joinedload(BookAuthor.author),
            )
            .order_by(Review.created_at.desc(), Review.id.desc())
            .limit(limit)
        ).all()

        return [
            CommunityReviewItem(
                id=review.id,
                rating=review.rating,
                content=review.content,
                contains_spoilers=review.contains_spoilers,
                created_at=review.created_at,
                username=review.user.username,
                display_name=review.user.display_name,
                book_id=review.book_id,
                open_library_id=_extract_open_library_id(review.book.api_id),
                book_title=review.book.title,
                book_authors=[
                    book_author.author.name
                    for book_author in review.book.book_authors
                ],
                book_cover_url=review.book.cover_url,
                book_publication_year=review.book.publication_year,
                book_total_pages=review.book.total_pages,
            )
            for review in reviews
        ]

    def _get_public_readers(
        self,
        db: Session,
        limit: int,
    ) -> list[CommunityReaderItem]:
        books_subq = (
            select(func.count(Library.id))
            .where(Library.user_id == User.id)
            .correlate(User)
            .scalar_subquery()
        )
        reviews_subq = (
            select(func.count(Review.id))
            .where(Review.user_id == User.id)
            .correlate(User)
            .scalar_subquery()
        )

        users = db.scalars(
            select(User)
            .where(User.is_public.is_(True))
            .options(
                selectinload(User.library_entries).joinedload(Library.book),
                selectinload(User.reviews),
            )
            .order_by(
                (books_subq + reviews_subq).desc(),
                User.created_at.desc(),
                User.id.desc(),
            )
            .limit(limit)
        ).all()

        items: list[CommunityReaderItem] = []
        for user in users:
            entries = sorted(
                user.library_entries,
                key=lambda entry: (entry.added_at, entry.id),
                reverse=True,
            )
            finished_count = sum(
                1 for entry in entries if entry.status == ReadingStatus.FINISHED
            )
            reading_entry = next(
                (
                    entry
                    for entry in entries
                    if entry.status == ReadingStatus.READING
                ),
                None,
            )
            items.append(
                CommunityReaderItem(
                    username=user.username,
                    display_name=user.display_name,
                    bio=user.bio,
                    favorite_genre=user.favorite_genre,
                    books_count=len(entries),
                    finished_count=finished_count,
                    reviews_count=len(user.reviews),
                    currently_reading_title=(
                        reading_entry.book.title
                        if reading_entry is not None
                        else None
                    ),
                )
            )

        return items


def _extract_open_library_id(api_id: str | None) -> str | None:
    if api_id is None:
        return None
    return api_id.removeprefix("openlibrary:")

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.enums.reading_status import ReadingStatus
from app.models.author import Author
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.review import Review
from app.models.user import User
from app.schemas.community import (
    CommunityBookItem,
    CommunityBrowseResponse,
    CommunityBrowseSection,
    CommunityOverviewResponse,
    CommunityReaderItem,
    CommunityReadingItem,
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

    def browse(
        self,
        db: Session,
        section: CommunityBrowseSection,
        query: str | None = None,
        limit: int = 18,
        offset: int = 0,
    ) -> CommunityBrowseResponse:
        cleaned_query = query.strip() if query else None
        if section == "books":
            total, books = self._browse_books(db, cleaned_query, limit, offset)
            return CommunityBrowseResponse(section=section, total=total, books=books)
        if section == "readers":
            total, readers = self._browse_readers(db, cleaned_query, limit, offset)
            return CommunityBrowseResponse(section=section, total=total, readers=readers)
        if section == "reviews":
            total, reviews = self._browse_reviews(db, cleaned_query, limit, offset)
            return CommunityBrowseResponse(section=section, total=total, reviews=reviews)
        total, reading_now = self._browse_reading_now(db, cleaned_query, limit, offset)
        return CommunityBrowseResponse(
            section=section,
            total=total,
            reading_now=reading_now,
        )

    def _browse_books(
        self,
        db: Session,
        query: str | None,
        limit: int,
        offset: int,
    ) -> tuple[int, list[CommunityBookItem]]:
        base = select(Book.id)
        if query:
            pattern = _like_pattern(query)
            author_match = (
                select(BookAuthor.book_id)
                .join(Author, Author.id == BookAuthor.author_id)
                .where(func.lower(Author.name).like(pattern, escape="\\"))
            )
            base = base.where(
                or_(
                    func.lower(Book.title).like(pattern, escape="\\"),
                    Book.id.in_(author_match),
                )
            )

        total = int(db.scalar(select(func.count()).select_from(base.subquery())) or 0)
        book_ids = list(
            db.scalars(
                base.order_by(Book.created_at.desc(), Book.id.desc())
                .offset(offset)
                .limit(limit)
            ).all()
        )
        return total, self._load_community_books_in_order(db, book_ids)

    def _browse_readers(
        self,
        db: Session,
        query: str | None,
        limit: int,
        offset: int,
    ) -> tuple[int, list[CommunityReaderItem]]:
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

        filters = [User.is_public.is_(True)]
        if query:
            pattern = _like_pattern(query)
            filters.append(
                or_(
                    func.lower(User.username).like(pattern, escape="\\"),
                    func.lower(func.coalesce(User.display_name, "")).like(
                        pattern, escape="\\"
                    ),
                    func.lower(func.coalesce(User.favorite_genre, "")).like(
                        pattern, escape="\\"
                    ),
                )
            )

        total = int(
            db.scalar(select(func.count(User.id)).where(*filters)) or 0
        )
        users = db.scalars(
            select(User)
            .where(*filters)
            .options(
                selectinload(User.library_entries).joinedload(Library.book),
                selectinload(User.reviews),
            )
            .order_by(
                (books_subq + reviews_subq).desc(),
                User.created_at.desc(),
                User.id.desc(),
            )
            .offset(offset)
            .limit(limit)
        ).all()

        return total, [_to_reader_item(user) for user in users]

    def _browse_reviews(
        self,
        db: Session,
        query: str | None,
        limit: int,
        offset: int,
    ) -> tuple[int, list[CommunityReviewItem]]:
        base = (
            select(Review.id)
            .join(User, Review.user_id == User.id)
            .join(Book, Review.book_id == Book.id)
            .where(User.is_public.is_(True))
        )
        if query:
            pattern = _like_pattern(query)
            base = base.where(
                or_(
                    func.lower(Book.title).like(pattern, escape="\\"),
                    func.lower(User.username).like(pattern, escape="\\"),
                    func.lower(func.coalesce(Review.content, "")).like(
                        pattern, escape="\\"
                    ),
                )
            )

        total = int(db.scalar(select(func.count()).select_from(base.subquery())) or 0)
        review_ids = list(
            db.scalars(
                base.order_by(Review.created_at.desc(), Review.id.desc())
                .offset(offset)
                .limit(limit)
            ).all()
        )
        if not review_ids:
            return total, []

        reviews = db.scalars(
            select(Review)
            .where(Review.id.in_(review_ids))
            .options(
                joinedload(Review.user),
                joinedload(Review.book)
                .selectinload(Book.book_authors)
                .joinedload(BookAuthor.author),
            )
        ).all()
        by_id = {review.id: review for review in reviews}
        ordered = [by_id[rid] for rid in review_ids if rid in by_id]
        return total, [_to_review_item(review) for review in ordered]

    def _browse_reading_now(
        self,
        db: Session,
        query: str | None,
        limit: int,
        offset: int,
    ) -> tuple[int, list[CommunityReadingItem]]:
        base = (
            select(Library.id)
            .join(User, Library.user_id == User.id)
            .join(Book, Library.book_id == Book.id)
            .where(
                User.is_public.is_(True),
                Library.status == ReadingStatus.READING,
            )
        )
        if query:
            pattern = _like_pattern(query)
            base = base.where(
                or_(
                    func.lower(Book.title).like(pattern, escape="\\"),
                    func.lower(User.username).like(pattern, escape="\\"),
                )
            )

        total = int(db.scalar(select(func.count()).select_from(base.subquery())) or 0)
        entry_ids = list(
            db.scalars(
                base.order_by(Library.updated_at.desc(), Library.id.desc())
                .offset(offset)
                .limit(limit)
            ).all()
        )
        if not entry_ids:
            return total, []

        entries = db.scalars(
            select(Library)
            .where(Library.id.in_(entry_ids))
            .options(
                joinedload(Library.user),
                joinedload(Library.book)
                .selectinload(Book.book_authors)
                .joinedload(BookAuthor.author),
            )
        ).all()
        by_id = {entry.id: entry for entry in entries}
        ordered = [by_id[eid] for eid in entry_ids if eid in by_id]

        items = [
            CommunityReadingItem(
                entry_id=entry.id,
                username=entry.user.username,
                display_name=entry.user.display_name,
                current_page=entry.current_page,
                total_pages=entry.book.total_pages,
                re_read_count=entry.re_read_count,
                book_id=entry.book.id,
                open_library_id=_extract_open_library_id(entry.book.api_id),
                book_title=entry.book.title,
                book_authors=[
                    book_author.author.name
                    for book_author in entry.book.book_authors
                ],
                book_cover_url=entry.book.cover_url,
                book_publication_year=entry.book.publication_year,
            )
            for entry in ordered
        ]
        return total, items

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

        return [_to_review_item(review) for review in reviews]

    def _get_public_readers(
        self,
        db: Session,
        limit: int,
    ) -> list[CommunityReaderItem]:
        _, readers = self._browse_readers(db, None, limit, 0)
        return readers


def _to_review_item(review: Review) -> CommunityReviewItem:
    return CommunityReviewItem(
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


def _to_reader_item(user: User) -> CommunityReaderItem:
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
    return CommunityReaderItem(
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


def _like_pattern(query: str) -> str:
    escaped = (
        query.lower()
        .replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
    )
    return f"%{escaped}%"


def _extract_open_library_id(api_id: str | None) -> str | None:
    if api_id is None:
        return None
    return api_id.removeprefix("openlibrary:")

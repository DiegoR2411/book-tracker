from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.exceptions.books import CatalogBookNotFoundError
from app.exceptions.reviews import ReviewAlreadyExistsError, ReviewNotFoundError
from app.models.book import Book
from app.models.review import Review
from app.models.user import User
from app.schemas.reviews import ReviewCreateRequest, ReviewResponse, ReviewUpdateRequest


class ReviewService:
    def list_for_book(
        self,
        db: Session,
        book_id: int,
        limit: int | None = None,
        offset: int = 0,
    ) -> list[ReviewResponse]:
        self._require_book(db, book_id)

        statement = (
            select(Review)
            .options(joinedload(Review.user))
            .where(Review.book_id == book_id)
            .order_by(Review.created_at.desc(), Review.id.desc())
        )
        if offset > 0:
            statement = statement.offset(offset)
        if limit is not None:
            statement = statement.limit(limit)

        reviews = db.scalars(statement).all()
        return [_to_response(review) for review in reviews]

    def create(
        self,
        db: Session,
        user: User,
        book_id: int,
        request: ReviewCreateRequest,
    ) -> ReviewResponse:
        self._require_book(db, book_id)

        review = Review(
            user_id=user.id,
            book_id=book_id,
            rating=request.rating,
            content=request.content,
            contains_spoilers=request.contains_spoilers,
        )
        db.add(review)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            existing_review = db.scalar(
                select(Review).where(
                    Review.user_id == user.id,
                    Review.book_id == book_id,
                )
            )
            if existing_review is None:
                raise
            raise ReviewAlreadyExistsError from exc

        return self._get_response(db, user.id, book_id, review.id)

    def update(
        self,
        db: Session,
        user: User,
        book_id: int,
        review_id: int,
        request: ReviewUpdateRequest,
    ) -> ReviewResponse:
        self._require_book(db, book_id)

        review = db.scalar(
            select(Review)
            .where(
                Review.id == review_id,
                Review.book_id == book_id,
                Review.user_id == user.id,
            )
        )
        if review is None:
            raise ReviewNotFoundError

        review.rating = request.rating
        review.content = request.content
        review.contains_spoilers = request.contains_spoilers
        db.commit()
        return self._get_response(db, user.id, book_id, review.id)

    def delete(
        self,
        db: Session,
        user: User,
        book_id: int,
        review_id: int,
    ) -> None:
        self._require_book(db, book_id)

        review = db.scalar(
            select(Review).where(
                Review.id == review_id,
                Review.book_id == book_id,
                Review.user_id == user.id,
            )
        )
        if review is None:
            raise ReviewNotFoundError

        db.delete(review)
        db.commit()

    def _require_book(self, db: Session, book_id: int) -> Book:
        book = db.get(Book, book_id)
        if book is None:
            raise CatalogBookNotFoundError
        return book

    def _get_response(
        self,
        db: Session,
        user_id: int,
        book_id: int,
        review_id: int,
    ) -> ReviewResponse:
        review = db.scalar(
            select(Review)
            .options(joinedload(Review.user))
            .where(
                Review.id == review_id,
                Review.book_id == book_id,
                Review.user_id == user_id,
            )
        )
        if review is None:
            raise ReviewNotFoundError
        return _to_response(review)


def _to_response(review: Review) -> ReviewResponse:
    return ReviewResponse(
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

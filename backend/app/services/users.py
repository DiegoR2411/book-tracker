from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.enums.reading_status import ReadingStatus
from app.exceptions.auth import InvalidCredentialsError
from app.exceptions.users import (
    EmailAlreadyExistsError,
    UsernameAlreadyExistsError,
    UserNotFoundError,
)
from app.models.auth_token import RefreshToken
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.review import Review
from app.models.user import User
from app.schemas.users import (
    ProfileBookSummary,
    ProfileReviewSummary,
    PublicUserProfileResponse,
    ReadingStatsResponse,
    UserCreate,
    UserPasswordChangeRequest,
    UserProfileResponse,
    UserProfileUpdateRequest,
)
from app.utils.password import hash_password, verify_password

PROFILE_PREVIEW_LIMIT = 6


class UserService:
    def create_user(self, db: Session, user_data: UserCreate) -> User:
        normalized_email = user_data.email.strip().lower()

        existing_username = db.scalar(
            select(User).where(User.username == user_data.username)
        )
        if existing_username is not None:
            raise UsernameAlreadyExistsError("Username already exists")

        existing_email = db.scalar(
            select(User).where(User.email == normalized_email)
        )
        if existing_email is not None:
            raise EmailAlreadyExistsError("Email already exists")

        user = User(
            username=user_data.username,
            email=normalized_email,
            hashed_password=hash_password(user_data.password),
        )
        db.add(user)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            if db.scalar(select(User).where(User.username == user_data.username)) is not None:
                raise UsernameAlreadyExistsError("Username already exists") from exc
            if db.scalar(select(User).where(User.email == normalized_email)) is not None:
                raise EmailAlreadyExistsError("Email already exists") from exc
            raise

        db.refresh(user)
        return user

    def get_my_profile(self, db: Session, user: User) -> UserProfileResponse:
        stats = self._compute_reading_stats(db, user.id)
        return UserProfileResponse(
            id=user.id,
            username=user.username,
            email=user.email,
            display_name=user.display_name,
            bio=user.bio,
            favorite_genre=user.favorite_genre,
            annual_reading_goal=user.annual_reading_goal,
            is_public=user.is_public,
            created_at=user.created_at,
            stats=stats,
        )

    def update_profile(
        self,
        db: Session,
        user: User,
        updates: UserProfileUpdateRequest,
    ) -> UserProfileResponse:
        fields = updates.model_fields_set

        if "username" in fields and updates.username is not None:
            if updates.username != user.username:
                existing = db.scalar(
                    select(User).where(
                        User.username == updates.username,
                        User.id != user.id,
                    )
                )
                if existing is not None:
                    raise UsernameAlreadyExistsError("Username already exists")
                user.username = updates.username

        if "display_name" in fields:
            user.display_name = updates.display_name
        if "bio" in fields:
            user.bio = updates.bio
        if "favorite_genre" in fields:
            user.favorite_genre = updates.favorite_genre
        if "annual_reading_goal" in fields:
            user.annual_reading_goal = updates.annual_reading_goal
        if "is_public" in fields and updates.is_public is not None:
            user.is_public = updates.is_public

        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            if (
                "username" in fields
                and updates.username is not None
                and db.scalar(
                    select(User).where(
                        User.username == updates.username,
                        User.id != user.id,
                    )
                )
                is not None
            ):
                raise UsernameAlreadyExistsError("Username already exists") from exc
            raise

        db.refresh(user)
        return self.get_my_profile(db, user)

    def change_password(
        self,
        db: Session,
        user: User,
        payload: UserPasswordChangeRequest,
    ) -> None:
        if not verify_password(payload.current_password, user.hashed_password):
            raise InvalidCredentialsError()
        now = datetime.now(timezone.utc)
        user.hashed_password = hash_password(payload.new_password)
        db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.user_id == user.id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        db.commit()

    def get_public_profile(
        self,
        db: Session,
        viewer: User,
        username: str,
    ) -> PublicUserProfileResponse:
        target = db.scalar(select(User).where(User.username == username))
        if target is None or (not target.is_public and target.id != viewer.id):
            raise UserNotFoundError

        entries = db.scalars(
            select(Library)
            .options(
                joinedload(Library.book)
                .selectinload(Book.book_authors)
                .joinedload(BookAuthor.author)
            )
            .where(Library.user_id == target.id)
            .order_by(Library.updated_at.desc(), Library.id.desc())
        ).all()

        reviews = db.scalars(
            select(Review)
            .options(joinedload(Review.book))
            .where(Review.user_id == target.id)
            .order_by(Review.created_at.desc(), Review.id.desc())
        ).all()

        stats = _build_reading_stats(entries, reviews)

        currently_reading = [
            _to_book_summary(entry)
            for entry in entries
            if entry.status == ReadingStatus.READING
        ][:PROFILE_PREVIEW_LIMIT]

        finished_entries = sorted(
            (entry for entry in entries if entry.status == ReadingStatus.FINISHED),
            key=lambda entry: (
                entry.finish_date is not None,
                entry.finish_date or datetime.min.date(),
                entry.id,
            ),
            reverse=True,
        )[:PROFILE_PREVIEW_LIMIT]
        recent_finished = [_to_book_summary(entry) for entry in finished_entries]

        recent_reviews = [
            ProfileReviewSummary(
                id=review.id,
                book_id=review.book_id,
                book_title=review.book.title,
                book_cover_url=review.book.cover_url,
                rating=review.rating,
                content=review.content,
                contains_spoilers=review.contains_spoilers,
                created_at=review.created_at,
            )
            for review in reviews[:PROFILE_PREVIEW_LIMIT]
        ]

        return PublicUserProfileResponse(
            id=target.id,
            username=target.username,
            display_name=target.display_name,
            bio=target.bio,
            favorite_genre=target.favorite_genre,
            annual_reading_goal=target.annual_reading_goal,
            is_public=target.is_public,
            created_at=target.created_at,
            stats=stats,
            currently_reading=currently_reading,
            recent_finished=recent_finished,
            recent_reviews=recent_reviews,
        )

    def _compute_reading_stats(self, db: Session, user_id: int) -> ReadingStatsResponse:
        entries = db.scalars(select(Library).where(Library.user_id == user_id)).all()
        reviews = db.scalars(select(Review).where(Review.user_id == user_id)).all()
        return _build_reading_stats(entries, reviews)


def _build_reading_stats(
    entries: list[Library],
    reviews: list[Review],
) -> ReadingStatsResponse:
    current_year = datetime.now(timezone.utc).year
    counts = {status: 0 for status in ReadingStatus}
    rereading = 0
    total_rereads = 0
    finished_this_year = 0
    total_pages_read = 0

    for entry in entries:
        counts[entry.status] += 1
        total_pages_read += entry.current_page
        total_rereads += entry.re_read_count
        if entry.status == ReadingStatus.READING and entry.re_read_count > 0:
            rereading += 1
        if (
            entry.status == ReadingStatus.FINISHED
            and entry.finish_date is not None
            and entry.finish_date.year == current_year
        ):
            finished_this_year += 1

    ratings = [review.rating for review in reviews if review.rating is not None]
    average_rating = round(sum(ratings) / len(ratings), 1) if ratings else None

    return ReadingStatsResponse(
        total_books=len(entries),
        want_to_read=counts[ReadingStatus.WANT_TO_READ],
        reading=counts[ReadingStatus.READING],
        finished=counts[ReadingStatus.FINISHED],
        on_hold=counts[ReadingStatus.ON_HOLD],
        dropped=counts[ReadingStatus.DROPPED],
        rereading=rereading,
        total_rereads=total_rereads,
        finished_this_year=finished_this_year,
        total_pages_read=total_pages_read,
        total_reviews=len(reviews),
        average_rating=average_rating,
    )


def _to_book_summary(entry: Library) -> ProfileBookSummary:
    book = entry.book
    return ProfileBookSummary(
        book_id=book.id,
        open_library_id=(
            book.api_id.removeprefix("openlibrary:")
            if book.api_id is not None
            else None
        ),
        title=book.title,
        author_names=[
            book_author.author.name for book_author in book.book_authors
        ],
        cover_url=book.cover_url,
        status=entry.status,
        current_page=entry.current_page,
        total_pages=book.total_pages,
        finish_date=entry.finish_date,
    )

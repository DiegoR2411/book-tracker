import unittest
from datetime import date

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import app.models
from app.database.session import engine
from app.enums.reading_status import ReadingStatus
from app.exceptions.books import BookAlreadyInLibraryError
from app.exceptions.reviews import ReviewAlreadyExistsError
from app.models.book import Book
from app.models.library import Library
from app.models.review import Review
from app.models.user import User
from app.schemas.books import OpenLibraryBook
from app.schemas.library import (
    UpdateReadingDatesRequest,
    UpdateReadingStatusRequest,
)
from app.schemas.reviews import ReviewCreateRequest, ReviewUpdateRequest
from app.services.library import LibraryService
from app.services.reviews import ReviewService


class PostgreSQLLibraryIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.assertEqual(engine.dialect.name, "postgresql")
        with engine.begin() as connection:
            connection.execute(
                text(
                    "TRUNCATE TABLE reviews, library, book_authors, authors, books, users "
                    "RESTART IDENTITY CASCADE"
                )
            )

        self.db = Session(engine)
        self.library_service = LibraryService()
        self.review_service = ReviewService()
        self.user = User(
            username="postgres-reader",
            email="postgres-reader@example.com",
            hashed_password="test-hash",
        )
        self.other_user = User(
            username="other-postgres-reader",
            email="other-postgres-reader@example.com",
            hashed_password="test-hash",
        )
        self.db.add_all([self.user, self.other_user])
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def test_library_status_dates_and_reviews_persist_in_postgresql(self):
        entry = self.library_service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL27482W",
                title="The Hobbit",
                author_names=["J.R.R. Tolkien"],
                total_pages=310,
            ),
        )
        self.assertEqual(entry.status, ReadingStatus.WANT_TO_READ)
        self.assertIsNone(entry.start_date)
        self.assertIsNone(entry.finish_date)

        reading = self.library_service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )
        self.assertEqual(reading.start_date, date.today())

        historical_start = date(2020, 1, 2)
        corrected = self.library_service.update_dates(
            self.db,
            self.user,
            entry.id,
            UpdateReadingDatesRequest(
                start_date=historical_start,
                finish_date=None,
            ),
        )
        self.assertEqual(corrected.start_date, historical_start)

        on_hold = self.library_service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.ON_HOLD),
        )
        self.assertEqual(on_hold.start_date, historical_start)

        finished = self.library_service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.FINISHED),
        )
        self.assertEqual(finished.status, ReadingStatus.FINISHED)
        self.assertEqual(finished.current_page, 310)
        self.assertEqual(finished.start_date, historical_start)
        self.assertEqual(finished.finish_date, date.today())

        review = self.review_service.create(
            self.db,
            self.user,
            entry.book.id,
            ReviewCreateRequest(rating=5, content="Excellent"),
        )
        updated_review = self.review_service.update(
            self.db,
            self.user,
            entry.book.id,
            review.id,
            ReviewUpdateRequest(rating=4, content="Still excellent"),
        )
        self.assertEqual(updated_review.rating, 4)

        self.db.expire_all()
        persisted = self.library_service.get_entry_detail(
            self.db,
            self.user,
            entry.id,
        )
        self.assertEqual(persisted.status, ReadingStatus.FINISHED)
        self.assertEqual(persisted.start_date, historical_start)
        self.assertEqual(persisted.reviews[0].content, "Still excellent")

        self.library_service.remove_entry(self.db, self.user, entry.id)
        self.assertIsNotNone(self.db.get(Book, entry.book.id))
        self.assertEqual(
            self.review_service.list_for_book(self.db, entry.book.id)[0].id,
            review.id,
        )

    def test_postgresql_enforces_unique_review_and_rating_constraints(self):
        entry = self.library_service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(open_library_id="OL27482W", title="The Hobbit"),
        )
        self.review_service.create(
            self.db,
            self.user,
            entry.book.id,
            ReviewCreateRequest(rating=5),
        )
        with self.assertRaises(ReviewAlreadyExistsError):
            self.review_service.create(
                self.db,
                self.user,
                entry.book.id,
                ReviewCreateRequest(content="Duplicate"),
            )

        invalid_review = Review(
            user_id=self.other_user.id,
            book_id=entry.book.id,
            rating=6,
            content="Invalid rating",
            contains_spoilers=False,
        )
        self.db.add(invalid_review)
        with self.assertRaises(IntegrityError):
            self.db.flush()
        self.db.rollback()

    def test_catalog_book_can_be_shared_but_library_entries_are_user_scoped(self):
        book_data = OpenLibraryBook(
            open_library_id="OL123W",
            title="Shared book",
        )
        first_entry = self.library_service.add_book(self.db, self.user, book_data)
        second_entry = self.library_service.add_book(self.db, self.other_user, book_data)

        self.assertEqual(first_entry.book.id, second_entry.book.id)
        self.assertEqual(len(self.library_service.list_entries(self.db, self.user)), 1)
        self.assertEqual(
            len(self.library_service.list_entries(self.db, self.other_user)),
            1,
        )
        with self.assertRaises(BookAlreadyInLibraryError):
            self.library_service.add_book(self.db, self.user, book_data)


if __name__ == "__main__":
    unittest.main()

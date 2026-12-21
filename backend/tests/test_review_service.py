import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

import app.models
from app.database.session import Base
from app.exceptions.books import CatalogBookNotFoundError
from app.exceptions.reviews import ReviewAlreadyExistsError, ReviewNotFoundError
from app.models.book import Book
from app.models.author import Author
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.user import User
from app.schemas.reviews import ReviewCreateRequest, ReviewUpdateRequest
from app.services.library import LibraryService
from app.services.reviews import ReviewService


class ReviewServiceTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.service = ReviewService()
        self.reader = User(
            username="reader",
            email="reader@example.com",
            hashed_password="not-a-real-password-hash",
        )
        self.other_reader = User(
            username="other-reader",
            email="other@example.com",
            hashed_password="not-a-real-password-hash",
        )
        self.book = Book(source="test", title="The Hobbit")
        self.db.add_all([self.reader, self.other_reader, self.book])
        self.db.flush()
        author = Author(name="J. R. R. Tolkien")
        self.db.add(author)
        self.db.flush()
        self.db.add(
            BookAuthor(
                book_id=self.book.id,
                author_id=author.id,
                contribution_type="Author",
            )
        )
        self.entry = Library(user_id=self.reader.id, book_id=self.book.id)
        self.other_entry = Library(user_id=self.other_reader.id, book_id=self.book.id)
        self.db.add_all([self.entry, self.other_entry])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_create_update_list_detail_and_delete_review(self):
        review = self.service.create(
            self.db,
            self.reader,
            self.book.id,
            ReviewCreateRequest(rating=5, content="  A great book.  "),
        )
        self.assertEqual(review.rating, 5)
        self.assertEqual(review.content, "A great book.")
        self.assertEqual(review.username, "reader")
        self.assertEqual(
            len(self.service.list_for_book(self.db, self.book.id)),
            1,
        )

        detail = LibraryService().get_entry_detail(
            self.db,
            self.reader,
            self.entry.id,
        )
        self.assertEqual(detail.book.title, "The Hobbit")
        self.assertEqual(detail.book.author_names, ["J. R. R. Tolkien"])
        self.assertEqual(detail.reviews[0].id, review.id)
        self.assertEqual(
            len(self.service.list_for_book(self.db, self.book.id)),
            1,
        )

        updated = self.service.update(
            self.db,
            self.reader,
            self.book.id,
            review.id,
            ReviewUpdateRequest(rating=None, content="Updated comment"),
        )
        self.assertIsNone(updated.rating)
        self.assertEqual(updated.content, "Updated comment")

        self.service.delete(self.db, self.reader, self.book.id, review.id)
        self.assertEqual(
            self.service.list_for_book(self.db, self.book.id),
            [],
        )

    def test_review_requires_rating_or_nonempty_comment(self):
        for values in ({}, {"content": "   "}, {"rating": None, "content": None}):
            with self.subTest(values=values), self.assertRaises(ValueError):
                ReviewCreateRequest(**values)

        with self.assertRaises(ValueError):
            ReviewCreateRequest(rating=6)

    def test_only_one_review_per_user_and_book(self):
        self.service.create(
            self.db,
            self.reader,
            self.book.id,
            ReviewCreateRequest(rating=4),
        )

        with self.assertRaises(ReviewAlreadyExistsError):
            self.service.create(
                self.db,
                self.reader,
                self.book.id,
                ReviewCreateRequest(content="Another review"),
            )

    def test_users_can_only_update_or_delete_their_own_reviews(self):
        review = self.service.create(
            self.db,
            self.reader,
            self.book.id,
            ReviewCreateRequest(content="My review"),
        )

        with self.assertRaises(ReviewNotFoundError):
            self.service.update(
                self.db,
                self.other_reader,
                self.book.id,
                review.id,
                ReviewUpdateRequest(rating=2),
            )
        with self.assertRaises(ReviewNotFoundError):
            self.service.delete(
                self.db,
                self.other_reader,
                self.book.id,
                review.id,
            )

    def test_review_remains_manageable_after_removing_book_from_library(self):
        review = self.service.create(
            self.db,
            self.reader,
            self.book.id,
            ReviewCreateRequest(content="My review"),
        )
        self.db.delete(self.entry)
        self.db.commit()

        updated = self.service.update(
            self.db,
            self.reader,
            self.book.id,
            review.id,
            ReviewUpdateRequest(rating=5, content="Still my review"),
        )
        self.assertEqual(updated.content, "Still my review")

    def test_reviews_require_an_existing_catalog_book(self):
        with self.assertRaises(CatalogBookNotFoundError):
            self.service.list_for_book(self.db, 999)

    def test_list_reviews_supports_pagination(self):
        first = self.service.create(
            self.db,
            self.reader,
            self.book.id,
            ReviewCreateRequest(rating=5),
        )
        second = self.service.create(
            self.db,
            self.other_reader,
            self.book.id,
            ReviewCreateRequest(rating=4),
        )

        first_page = self.service.list_for_book(self.db, self.book.id, limit=1, offset=0)
        second_page = self.service.list_for_book(self.db, self.book.id, limit=1, offset=1)

        self.assertEqual(len(first_page), 1)
        self.assertEqual(len(second_page), 1)
        self.assertEqual({first_page[0].id, second_page[0].id}, {first.id, second.id})


if __name__ == "__main__":
    unittest.main()

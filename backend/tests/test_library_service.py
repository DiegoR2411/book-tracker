import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

import app.models
from app.database.session import Base
from app.enums.reading_status import ReadingStatus
from app.exceptions.books import (
    BookAlreadyInLibraryError,
    LibraryEntryNotFoundError,
)
from app.models.book import Book
from app.models.library import Library
from app.models.user import User
from app.schemas.books import AddLibraryBookRequest, UpdateReadingStatusRequest
from app.services.library import LibraryService


class LibraryServiceTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.service = LibraryService()
        self.user = User(
            username="reader",
            email="reader@example.com",
            hashed_password="not-a-real-password-hash",
        )
        self.other_user = User(
            username="another-reader",
            email="another@example.com",
            hashed_password="not-a-real-password-hash",
        )
        self.db.add_all([self.user, self.other_user])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_add_list_update_and_remove_book(self):
        request = AddLibraryBookRequest(
            open_library_id="OL123W",
            title="The Hobbit",
            author_names=["J. R. R. Tolkien"],
        )

        entry = self.service.add_book(self.db, self.user, request)
        self.assertEqual(entry.status, ReadingStatus.WANT_TO_READ)
        self.assertEqual(entry.book.title, "The Hobbit")
        self.assertEqual(entry.book.author_names, ["J. R. R. Tolkien"])
        self.assertEqual(len(self.service.list_entries(self.db, self.user)), 1)

        updated = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )
        self.assertEqual(updated.status, ReadingStatus.READING)

        self.service.remove_entry(self.db, self.user, entry.id)
        self.assertEqual(self.service.list_entries(self.db, self.user), [])

    def test_duplicate_book_is_rejected_for_same_user(self):
        request = AddLibraryBookRequest(
            open_library_id="OL123W",
            title="The Hobbit",
        )
        self.service.add_book(self.db, self.user, request)

        with self.assertRaises(BookAlreadyInLibraryError):
            self.service.add_book(self.db, self.user, request)

    def test_library_entries_are_scoped_to_the_owner(self):
        entry = self.service.add_book(
            self.db,
            self.user,
            AddLibraryBookRequest(open_library_id="OL123W", title="The Hobbit"),
        )

        self.assertEqual(self.service.list_entries(self.db, self.other_user), [])
        with self.assertRaises(LibraryEntryNotFoundError):
            self.service.update_status(
                self.db,
                self.other_user,
                entry.id,
                UpdateReadingStatusRequest(status=ReadingStatus.READ),
            )
        with self.assertRaises(LibraryEntryNotFoundError):
            self.service.remove_entry(self.db, self.other_user, entry.id)

    def test_existing_book_without_catalog_id_can_be_listed(self):
        book = Book(source="manual", title="Old book")
        self.db.add(book)
        self.db.flush()
        self.db.add(Library(user_id=self.user.id, book_id=book.id))
        self.db.commit()

        entries = self.service.list_entries(self.db, self.user)

        self.assertEqual(entries[0].book.title, "Old book")
        self.assertIsNone(entries[0].book.open_library_id)


if __name__ == "__main__":
    unittest.main()

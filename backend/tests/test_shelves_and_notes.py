import unittest

from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.database.session import Base
from app.exceptions.books import LibraryEntryNotFoundError
from app.exceptions.shelves import (
    ReadingNoteNotFoundError,
    ShelfAlreadyExistsError,
    ShelfNotFoundError,
)
from app.models.book import Book
from app.models.library import Library
from app.models.user import User
from app.schemas.shelves import (
    ReadingNoteCreateRequest,
    ReadingNoteUpdateRequest,
    ShelfCreateRequest,
    ShelfUpdateRequest,
)
from app.services.library import LibraryService
from app.services.shelves import ReadingNoteService, ShelfService


class ShelvesAndReadingNotesTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.shelf_service = ShelfService()
        self.note_service = ReadingNoteService()
        self.library_service = LibraryService()

        self.alice = User(
            username="alice",
            email="alice@example.com",
            hashed_password="hash",
        )
        self.bob = User(
            username="bob",
            email="bob@example.com",
            hashed_password="hash",
        )
        self.book1 = Book(
            api_id="openlibrary:OL1W",
            source="openlibrary",
            title="Dune",
        )
        self.book2 = Book(
            api_id="openlibrary:OL2W",
            source="openlibrary",
            title="The Hobbit",
        )
        self.db.add_all([self.alice, self.bob, self.book1, self.book2])
        self.db.flush()

        self.alice_entry1 = Library(user_id=self.alice.id, book_id=self.book1.id)
        self.alice_entry2 = Library(user_id=self.alice.id, book_id=self.book2.id)
        self.bob_entry = Library(user_id=self.bob.id, book_id=self.book1.id)
        self.db.add_all([self.alice_entry1, self.alice_entry2, self.bob_entry])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_shelf_crud_assignment_filtering_and_owner_isolation(self):
        favs = self.shelf_service.create_shelf(
            self.db,
            self.alice,
            ShelfCreateRequest(name="  Favorites  ", color="#56428C"),
        )
        self.assertEqual(favs.name, "Favorites")
        self.assertEqual(favs.color, "#56428c")
        self.assertEqual(favs.book_count, 0)

        # Case-insensitive duplicate rejected for same user, allowed for another user
        with self.assertRaises(ShelfAlreadyExistsError):
            self.shelf_service.create_shelf(
                self.db,
                self.alice,
                ShelfCreateRequest(name="favorites"),
            )
        bob_shelf = self.shelf_service.create_shelf(
            self.db,
            self.bob,
            ShelfCreateRequest(name="Favorites"),
        )

        # Assign Alice's shelf to entry 1
        self.shelf_service.replace_entry_shelves(
            self.db,
            self.alice,
            self.alice_entry1.id,
            [favs.id],
        )
        self.db.expire_all()

        # Cannot assign Bob's shelf to Alice's book
        with self.assertRaises(ShelfNotFoundError):
            self.shelf_service.replace_entry_shelves(
                self.db,
                self.alice,
                self.alice_entry1.id,
                [bob_shelf.id],
            )

        # Filter library by shelf_id returns only Dune
        filtered = self.library_service.list_entries(
            self.db,
            self.alice,
            shelf_id=favs.id,
        )
        self.assertEqual([entry.book.title for entry in filtered], ["Dune"])
        self.assertEqual([s.name for s in filtered[0].shelves], ["Favorites"])

        # Rename & recolor shelf
        renamed = self.shelf_service.update_shelf(
            self.db,
            self.alice,
            favs.id,
            ShelfUpdateRequest(name="All-time Favorites", color="#187070"),
        )
        self.assertEqual(renamed.name, "All-time Favorites")
        self.assertEqual(renamed.color, "#187070")
        self.assertEqual(renamed.book_count, 1)

        # Deleting shelf keeps book in library
        self.shelf_service.delete_shelf(self.db, self.alice, favs.id)
        self.db.expire_all()
        remaining = self.library_service.list_entries(self.db, self.alice)
        self.assertEqual(len(remaining), 2)
        self.assertEqual(remaining[0].shelves, [])

    def test_private_reading_notes_and_quotes_crud_and_detail_inclusion(self):
        note = self.note_service.create_note(
            self.db,
            self.alice,
            self.alice_entry1.id,
            ReadingNoteCreateRequest(
                content="Fear is the mind-killer.",
                page_number=12,
                is_quote=True,
            ),
        )
        self.assertTrue(note.is_quote)
        self.assertEqual(note.page_number, 12)

        # Included in owner's BookDetail response
        detail = self.library_service.get_entry_detail(
            self.db,
            self.alice,
            self.alice_entry1.id,
        )
        self.assertEqual(len(detail.notes), 1)
        self.assertEqual(detail.notes[0].content, "Fear is the mind-killer.")

        # Bob cannot view, create, update, or delete notes on Alice's entry
        with self.assertRaises(LibraryEntryNotFoundError):
            self.note_service.list_notes(self.db, self.bob, self.alice_entry1.id)
        with self.assertRaises(LibraryEntryNotFoundError):
            self.note_service.delete_note(
                self.db,
                self.bob,
                self.alice_entry1.id,
                note.id,
            )

        # Update note (including clearing page_number to None)
        updated = self.note_service.update_note(
            self.db,
            self.alice,
            self.alice_entry1.id,
            note.id,
            ReadingNoteUpdateRequest(
                content="Updated thought on Bene Gesserit litany.",
                page_number=None,
                is_quote=False,
            ),
        )
        self.assertFalse(updated.is_quote)
        self.assertIsNone(updated.page_number)
        self.assertEqual(updated.content, "Updated thought on Bene Gesserit litany.")

        # Delete note
        self.note_service.delete_note(
            self.db,
            self.alice,
            self.alice_entry1.id,
            note.id,
        )
        self.assertEqual(
            self.note_service.list_notes(self.db, self.alice, self.alice_entry1.id),
            [],
        )
        with self.assertRaises(ReadingNoteNotFoundError):
            self.note_service.delete_note(
                self.db,
                self.alice,
                self.alice_entry1.id,
                note.id,
            )

    def test_schema_rejects_invalid_color_or_blank_note(self):
        with self.assertRaises(ValidationError):
            ShelfCreateRequest(name="Bad color", color="not-a-hex")
        with self.assertRaises(ValidationError):
            ReadingNoteCreateRequest(content="   ")


if __name__ == "__main__":
    unittest.main()

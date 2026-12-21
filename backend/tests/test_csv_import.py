import unittest

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.database.session import Base
from app.enums.reading_status import ReadingStatus
from app.models.book import Book
from app.models.library import Library
from app.models.reading_note import ReadingNote
from app.models.review import Review
from app.models.shelf import Shelf
from app.models.user import User
from app.schemas.imports import CsvImportRequest
from app.services.imports import LibraryImportService
from app.services.library import LibraryService


GOODREADS_SAMPLE_CSV = """\ufeffBook Id,Title,Author,Additional Authors,ISBN,ISBN13,My Rating,Number of Pages,Original Publication Year,Date Read,Date Added,Bookshelves,Exclusive Shelf,My Review,Private Notes,Read Count
1,"Dune","Frank Herbert","",="0441172717",="9780441172719",5,412,1965,2024/03/15,2024/01/10,"favorites, sci-fi, read",read,"Masterpiece.<br/>Highly recommended!","Remember the litany against fear.",2
2,"Project Hail Mary","Andy Weir","",="",="9780593135204",0,496,2021,,2025/01/05,"sci-fi, currently-reading",currently-reading,,,1
3,"The Name of the Wind","Patrick Rothfuss","",="",="",0,662,2007,,2025/02/01,"fantasy, to-read",to-read,,,0
4,"","Missing Title Author","",="",="",0,100,2000,,,to-read,to-read,,,0
"""


class CsvImportServiceTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.import_service = LibraryImportService()
        self.library_service = LibraryService()

        self.user = User(
            username="reader",
            email="reader@example.com",
            hashed_password="hash",
        )
        self.db.add(self.user)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_imports_goodreads_csv_with_shelves_reviews_notes_and_skips_duplicates(self):
        summary = self.import_service.import_csv(
            self.db,
            self.user,
            CsvImportRequest(csv_content=GOODREADS_SAMPLE_CSV),
        )

        self.assertEqual(summary.imported, 3)
        self.assertEqual(summary.skipped_duplicates, 0)
        self.assertEqual(summary.skipped_invalid, 1)
        self.assertEqual(summary.shelves_created, 3)  # favorites, sci-fi, fantasy
        self.assertEqual(summary.reviews_imported, 1)
        self.assertEqual(summary.notes_imported, 1)
        self.assertEqual(len(summary.errors), 1)

        entries = self.library_service.list_entries(self.db, self.user)
        by_title = {entry.book.title: entry for entry in entries}

        dune = by_title["Dune"]
        self.assertEqual(dune.status, ReadingStatus.FINISHED)
        self.assertEqual(dune.current_page, 412)
        self.assertEqual(dune.re_read_count, 1)  # Read Count 2 -> 1 re-read
        self.assertEqual(dune.book.isbn, "9780441172719")
        self.assertEqual(dune.book.publication_year, 1965)
        self.assertEqual(str(dune.finish_date), "2024-03-15")
        self.assertEqual({s.name for s in dune.shelves}, {"favorites", "sci-fi"})
        self.assertEqual(dune.user_rating, 5)

        review = self.db.scalar(
            select(Review).where(Review.user_id == self.user.id)
        )
        self.assertIsNotNone(review)
        self.assertEqual(review.content, "Masterpiece.\nHighly recommended!")

        note = self.db.scalar(
            select(ReadingNote).where(ReadingNote.user_id == self.user.id)
        )
        self.assertIsNotNone(note)
        self.assertEqual(note.content, "Remember the litany against fear.")

        hail_mary = by_title["Project Hail Mary"]
        self.assertEqual(hail_mary.status, ReadingStatus.READING)
        self.assertEqual(str(hail_mary.start_date), "2025-01-05")

        notw = by_title["The Name of the Wind"]
        self.assertEqual(notw.status, ReadingStatus.WANT_TO_READ)
        self.assertIsNone(notw.start_date)
        self.assertIsNone(notw.finish_date)

        # Re-importing the exact same CSV skips all 3 as duplicates cleanly
        second = self.import_service.import_csv(
            self.db,
            self.user,
            CsvImportRequest(csv_content=GOODREADS_SAMPLE_CSV),
        )
        self.assertEqual(second.imported, 0)
        self.assertEqual(second.skipped_duplicates, 3)
        self.assertEqual(second.shelves_created, 0)
        self.assertEqual(second.reviews_imported, 0)

    def test_reuses_existing_catalog_book_by_isbn_and_supports_booktracker_export(self):
        existing_book = Book(
            api_id="openlibrary:OL27482W",
            source="openlibrary",
            title="The Hobbit",
            isbn="9780547928227",
            total_pages=310,
        )
        self.db.add(existing_book)
        self.db.commit()

        booktracker_csv = (
            "Title,Authors,Status,Current Page,Total Pages,Rating,Re-reads,"
            "Start Date,Finish Date,Publication Year,ISBN\n"
            'The Hobbit,J. R. R. Tolkien,Terminado,310,310,5,2,2024-01-01,2024-01-10,1937,9780547928227\n'
        )
        summary = self.import_service.import_csv(
            self.db,
            self.user,
            CsvImportRequest(csv_content=booktracker_csv),
        )
        self.assertEqual(summary.imported, 1)
        self.assertEqual(summary.reviews_imported, 1)

        entry = self.db.scalar(
            select(Library).where(Library.user_id == self.user.id)
        )
        self.assertIsNotNone(entry)
        self.assertEqual(entry.book_id, existing_book.id)
        self.assertEqual(entry.re_read_count, 2)
        self.assertEqual(self.db.query(Book).count(), 1)

    def test_rejects_csv_missing_title_column(self):
        summary = self.import_service.import_csv(
            self.db,
            self.user,
            CsvImportRequest(csv_content="Author,Pages\nSomeone,100\n"),
        )
        self.assertEqual(summary.imported, 0)
        self.assertEqual(summary.skipped_invalid, 1)
        self.assertIn("Title", summary.errors[0].reason)
        self.assertEqual(self.db.query(Shelf).count(), 0)


if __name__ == "__main__":
    unittest.main()

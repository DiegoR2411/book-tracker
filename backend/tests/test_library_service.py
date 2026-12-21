import unittest
from datetime import date, timedelta

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

import app.models
from app.database.session import Base
from app.enums.reading_status import ReadingStatus
from app.exceptions.books import (
    BookAlreadyInLibraryError,
    BookNotFinishedForRereadError,
    LibraryEntryNotFoundError,
    ReadingDatesInconsistentError,
    ReadingProgressOutOfRangeError,
    TotalPagesRequiredError,
)
from app.models.book import Book
from app.models.library import Library
from app.models.user import User
from app.schemas.books import OpenLibraryBook
from app.schemas.library import (
    UpdateReadingDatesRequest,
    UpdateReadingProgressRequest,
    UpdateReadingStatusRequest,
)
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
        request = OpenLibraryBook(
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
        self.assertIsNotNone(updated.start_date)
        self.assertIsNone(updated.finish_date)

        self.service.remove_entry(self.db, self.user, entry.id)
        self.assertEqual(self.service.list_entries(self.db, self.user), [])
        self.assertIsNotNone(self.db.get(Book, entry.book.id))

    def test_duplicate_book_is_rejected_for_same_user(self):
        request = OpenLibraryBook(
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
            OpenLibraryBook(open_library_id="OL123W", title="The Hobbit"),
        )

        self.assertEqual(self.service.list_entries(self.db, self.other_user), [])
        with self.assertRaises(LibraryEntryNotFoundError):
            self.service.update_status(
                self.db,
                self.other_user,
                entry.id,
                UpdateReadingStatusRequest(status=ReadingStatus.FINISHED),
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

    def test_progress_starts_reading_and_rejects_pages_over_total(self):
        entry = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL123W",
                title="The Hobbit",
                total_pages=310,
            ),
        )

        updated = self.service.update_progress(
            self.db,
            self.user,
            entry.id,
            UpdateReadingProgressRequest(current_page=42).current_page,
        )

        self.assertEqual(updated.current_page, 42)
        self.assertEqual(updated.status, ReadingStatus.READING)
        self.assertIsNotNone(updated.start_date)
        self.assertIsNone(updated.finish_date)
        with self.assertRaises(ReadingProgressOutOfRangeError):
            self.service.update_progress(self.db, self.user, entry.id, 311)

    def test_finishing_and_resuming_reading_starts_new_cycle(self):
        entry = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL123W",
                title="The Hobbit",
                total_pages=310,
            ),
        )

        completed = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.FINISHED),
        )

        self.assertEqual(completed.current_page, 310)
        self.assertIsNone(completed.start_date)
        self.assertIsNotNone(completed.finish_date)
        self.assertEqual(completed.re_read_count, 0)

        rereading = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )

        self.assertEqual(rereading.status, ReadingStatus.READING)
        self.assertEqual(rereading.current_page, 0)
        self.assertEqual(rereading.re_read_count, 1)
        self.assertIsNotNone(rereading.start_date)
        self.assertIsNone(rereading.finish_date)

        unchanged = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )
        self.assertEqual(unchanged.re_read_count, 1)

    def test_new_books_always_start_pending_without_reading_dates(self):
        entry = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL123W",
                title="The Hobbit",
                total_pages=310,
            ),
        )

        self.assertEqual(entry.current_page, 0)
        self.assertEqual(entry.status, ReadingStatus.WANT_TO_READ)
        self.assertIsNone(entry.start_date)
        self.assertIsNone(entry.finish_date)

    def test_on_hold_preserves_start_date_and_resume_does_not_replace_it(self):
        entry = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(open_library_id="OL123W", title="The Hobbit"),
        )
        reading = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )
        start_date = reading.start_date

        paused = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.ON_HOLD),
        )
        resumed = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )

        self.assertEqual(paused.start_date, start_date)
        self.assertIsNone(paused.finish_date)
        self.assertEqual(resumed.start_date, start_date)

    def test_dropping_and_resuming_starts_a_new_date_and_pending_clears_dates(self):
        entry = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(open_library_id="OL123W", title="The Hobbit"),
        )
        self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )
        historical_start = date.today() - timedelta(days=8)
        reading = self.service.update_dates(
            self.db,
            self.user,
            entry.id,
            UpdateReadingDatesRequest(
                start_date=historical_start,
                finish_date=None,
            ),
        )
        dropped = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.DROPPED),
        )
        resumed = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )

        self.assertEqual(dropped.start_date, historical_start)
        self.assertIsNone(dropped.finish_date)
        self.assertEqual(resumed.start_date, date.today())

        pending = self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.WANT_TO_READ),
        )
        self.assertIsNone(pending.start_date)
        self.assertIsNone(pending.finish_date)

    def test_manual_reading_dates_require_status_consistency(self):
        entry = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(open_library_id="OL123W", title="The Hobbit"),
        )
        with self.assertRaises(ReadingDatesInconsistentError):
            self.service.update_dates(
                self.db,
                self.user,
                entry.id,
                UpdateReadingDatesRequest(
                    start_date=date.today() - timedelta(days=3),
                    finish_date=None,
                ),
            )

        self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )
        start_date = date.today() - timedelta(days=10)
        finish_date = date.today() - timedelta(days=2)
        updated = self.service.update_dates(
            self.db,
            self.user,
            entry.id,
            UpdateReadingDatesRequest(
                start_date=start_date,
                finish_date=None,
            ),
        )
        self.assertEqual(updated.start_date, start_date)

        self.service.update_status(
            self.db,
            self.user,
            entry.id,
            UpdateReadingStatusRequest(status=ReadingStatus.FINISHED),
        )
        updated = self.service.update_dates(
            self.db,
            self.user,
            entry.id,
            UpdateReadingDatesRequest(
                start_date=start_date,
                finish_date=finish_date,
            ),
        )
        self.assertEqual(updated.start_date, start_date)
        self.assertEqual(updated.finish_date, finish_date)

    def test_manual_dates_reject_future_and_inverted_ranges(self):
        future = date.today() + timedelta(days=1)
        with self.assertRaises(ValueError):
            UpdateReadingDatesRequest(start_date=future, finish_date=None)
        with self.assertRaises(ValueError):
            UpdateReadingDatesRequest(
                start_date=date.today(),
                finish_date=date.today() - timedelta(days=1),
            )

    def test_add_open_library_book_reuses_local_catalog_without_refetching(self):
        fetched_ids = []

        def fetch_book(open_library_id: str) -> OpenLibraryBook:
            fetched_ids.append(open_library_id)
            return OpenLibraryBook(
                open_library_id=open_library_id,
                title="The Hobbit",
                author_names=["J. R. R. Tolkien"],
            )

        first = self.service.add_open_library_book(
            self.db,
            self.user,
            "OL123W",
            fetch_book,
        )
        second = self.service.add_open_library_book(
            self.db,
            self.other_user,
            "OL123W",
            fetch_book,
        )

        self.assertEqual(fetched_ids, ["OL123W"])
        self.assertEqual(first.book.id, second.book.id)

    def test_list_entries_supports_status_filtering_and_pagination(self):
        first = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(open_library_id="OL1W", title="Book One"),
        )
        second = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(open_library_id="OL2W", title="Book Two"),
        )
        third = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(open_library_id="OL3W", title="Book Three"),
        )
        self.service.update_status(
            self.db,
            self.user,
            second.id,
            UpdateReadingStatusRequest(status=ReadingStatus.READING),
        )

        reading_only = self.service.list_entries(
            self.db,
            self.user,
            status=ReadingStatus.READING,
        )
        self.assertEqual([entry.id for entry in reading_only], [second.id])

        paged = self.service.list_entries(
            self.db,
            self.user,
            limit=1,
            offset=1,
        )
        self.assertEqual(len(paged), 1)
        self.assertIn(paged[0].id, {first.id, second.id, third.id})

    def test_add_book_persists_description_and_exposes_review_ratings(self):
        from app.schemas.reviews import ReviewCreateRequest
        from app.services.reviews import ReviewService

        entry = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL27482W",
                title="The Hobbit",
                description="Bilbo Baggins goes on an unexpected journey.",
            ),
        )
        self.assertEqual(
            entry.book.description,
            "Bilbo Baggins goes on an unexpected journey.",
        )
        self.assertIsNone(entry.user_rating)
        self.assertIsNone(entry.book.average_rating)
        self.assertEqual(entry.book.review_count, 0)

        reviews = ReviewService()
        reviews.create(
            self.db,
            self.user,
            entry.book.id,
            ReviewCreateRequest(rating=5, content="Loved it"),
        )
        reviews.create(
            self.db,
            self.other_user,
            entry.book.id,
            ReviewCreateRequest(rating=4, content="Great classic"),
        )

        refreshed = self.service.list_entries(self.db, self.user)[0]
        self.assertEqual(refreshed.user_rating, 5)
        self.assertEqual(refreshed.book.average_rating, 4.5)
        self.assertEqual(refreshed.book.review_count, 2)

    def test_add_book_with_initial_finished_or_reading_status_sets_progress_and_dates(self):
        finished = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL900W",
                title="Already Read",
                total_pages=240,
            ),
            status=ReadingStatus.FINISHED,
        )
        self.assertEqual(finished.status, ReadingStatus.FINISHED)
        self.assertEqual(finished.current_page, 240)
        self.assertIsNone(finished.start_date)
        self.assertIsNotNone(finished.finish_date)

        reading = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL901W",
                title="Currently Reading",
                total_pages=300,
            ),
            status=ReadingStatus.READING,
        )
        self.assertEqual(reading.status, ReadingStatus.READING)
        self.assertEqual(reading.current_page, 0)
        self.assertIsNotNone(reading.start_date)
        self.assertIsNone(reading.finish_date)

    def test_progress_requires_total_pages_and_allows_setting_missing_total_pages(self):
        entry = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL902W",
                title="Unknown Length Book",
                total_pages=None,
            ),
        )

        with self.assertRaises(TotalPagesRequiredError):
            self.service.update_progress(self.db, self.user, entry.id, 50)

        with self.assertRaises(ReadingProgressOutOfRangeError):
            self.service.update_progress(
                self.db,
                self.user,
                entry.id,
                500,
                total_pages=200,
            )

        updated = self.service.update_progress(
            self.db,
            self.user,
            entry.id,
            50,
            total_pages=200,
        )
        self.assertEqual(updated.book.total_pages, 200)
        self.assertEqual(updated.current_page, 50)
        self.assertEqual(updated.status, ReadingStatus.READING)

    def test_setting_total_pages_on_finished_book_keeps_it_finished_at_100_percent(self):
        entry = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL903W",
                title="Finished Without Pages",
                total_pages=None,
            ),
            status=ReadingStatus.FINISHED,
        )
        self.assertEqual(entry.current_page, 0)

        completed = self.service.update_progress(
            self.db,
            self.user,
            entry.id,
            200,
            total_pages=200,
        )
        self.assertEqual(completed.status, ReadingStatus.FINISHED)
        self.assertEqual(completed.book.total_pages, 200)
        self.assertEqual(completed.current_page, 200)
        self.assertEqual(completed.re_read_count, 0)

    def test_start_reread_requires_finished_status_and_filters_rereads(self):
        pending = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL910W",
                title="Pending Book",
                total_pages=200,
            ),
        )
        with self.assertRaises(BookNotFinishedForRereadError):
            self.service.start_reread(self.db, self.user, pending.id)

        finished = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL911W",
                title="Favorite Classic",
                total_pages=300,
            ),
            status=ReadingStatus.FINISHED,
        )
        rereading = self.service.start_reread(self.db, self.user, finished.id)
        self.assertEqual(rereading.status, ReadingStatus.READING)
        self.assertEqual(rereading.re_read_count, 1)
        self.assertEqual(rereading.current_page, 0)
        self.assertIsNotNone(rereading.start_date)
        self.assertIsNone(rereading.finish_date)

        rereads_only = self.service.list_entries(self.db, self.user, re_read=True)
        self.assertEqual([e.id for e in rereads_only], [finished.id])

    def test_list_entries_page_supports_server_search_sorting_pagination_and_counts(self):
        from app.schemas.reviews import ReviewCreateRequest
        from app.services.reviews import ReviewService

        dune = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL100W",
                title="Dune",
                author_names=["Frank Herbert"],
                publication_year=1965,
                total_pages=400,
            ),
            status=ReadingStatus.READING,
        )
        self.service.update_progress(self.db, self.user, dune.id, 200)

        hobbit = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL200W",
                title="The Hobbit",
                author_names=["J. R. R. Tolkien"],
                publication_year=1937,
                total_pages=300,
            ),
            status=ReadingStatus.FINISHED,
        )
        camus = self.service.add_book(
            self.db,
            self.user,
            OpenLibraryBook(
                open_library_id="OL300W",
                title="A Stranger",
                author_names=["Albert Camus"],
                publication_year=1942,
                total_pages=150,
            ),
            status=ReadingStatus.WANT_TO_READ,
        )
        ReviewService().create(
            self.db,
            self.user,
            dune.book.id,
            ReviewCreateRequest(rating=5, content="Amazing"),
        )

        # Page 1 sorted by title (limit=2)
        page1 = self.service.list_entries_page(
            self.db,
            self.user,
            sort="title",
            limit=2,
            offset=0,
        )
        self.assertEqual(page1.total, 3)
        self.assertEqual([e.book.title for e in page1.items], ["A Stranger", "Dune"])
        self.assertEqual(page1.counts.total, 3)
        self.assertEqual(page1.counts.reading, 1)
        self.assertEqual(page1.counts.finished, 1)
        self.assertEqual(page1.counts.want_to_read, 1)
        self.assertEqual(page1.counts.total_pages_read, 500)
        self.assertEqual(page1.counts.finished_this_year, 1)
        self.assertEqual(
            page1.owned_open_library_ids,
            {"OL100W": dune.id, "OL200W": hobbit.id, "OL300W": camus.id},
        )

        # Page 2 sorted by title
        page2 = self.service.list_entries_page(
            self.db,
            self.user,
            sort="title",
            limit=2,
            offset=2,
        )
        self.assertEqual([e.book.title for e in page2.items], ["The Hobbit"])

        # Search by author name
        by_author = self.service.list_entries_page(
            self.db,
            self.user,
            query="herbert",
            limit=12,
            offset=0,
        )
        self.assertEqual(by_author.total, 1)
        self.assertEqual(by_author.items[0].book.title, "Dune")
        # Library-wide counts remain accurate even when filtered
        self.assertEqual(by_author.counts.total, 3)

        # Sort by rating puts Dune (5 stars) first
        by_rating = self.service.list_entries_page(
            self.db,
            self.user,
            sort="rating",
            limit=12,
            offset=0,
        )
        self.assertEqual(by_rating.items[0].book.title, "Dune")

        # Sort by progress puts The Hobbit (100%) then Dune (50%) then A Stranger (0%)
        by_progress = self.service.list_entries_page(
            self.db,
            self.user,
            sort="progress",
            limit=12,
            offset=0,
        )
        self.assertEqual(
            [e.book.title for e in by_progress.items],
            ["The Hobbit", "Dune", "A Stranger"],
        )

        # Sort by year descending puts Dune (1965) -> A Stranger (1942) -> The Hobbit (1937)
        by_year = self.service.list_entries_page(
            self.db,
            self.user,
            sort="year",
            limit=12,
            offset=0,
        )
        self.assertEqual(
            [e.book.title for e in by_year.items],
            ["Dune", "A Stranger", "The Hobbit"],
        )


if __name__ == "__main__":
    unittest.main()

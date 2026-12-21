import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.database.session import Base
from app.enums.reading_status import ReadingStatus
from app.models.author import Author
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.review import Review
from app.models.user import User
from app.services.community import CommunityService


class CommunityServiceTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.service = CommunityService()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_empty_community_overview(self):
        overview = self.service.get_overview(self.db)
        self.assertEqual(overview.stats.total_readers, 0)
        self.assertEqual(overview.stats.total_books, 0)
        self.assertEqual(overview.stats.total_reviews, 0)
        self.assertEqual(overview.stats.currently_reading_now, 0)
        self.assertEqual(overview.top_rated_books, [])
        self.assertEqual(overview.popular_books, [])
        self.assertEqual(overview.recent_reviews, [])
        self.assertEqual(overview.readers, [])

    def test_community_aggregates_ratings_popularity_and_respects_privacy(self):
        alice = User(
            username="alice",
            email="alice@example.com",
            hashed_password="hash",
            display_name="Alice Reader",
            favorite_genre="Sci-Fi",
            is_public=True,
        )
        bob = User(
            username="bob",
            email="bob@example.com",
            hashed_password="hash",
            display_name="Bob Private",
            is_public=False,
        )
        carol = User(
            username="carol",
            email="carol@example.com",
            hashed_password="hash",
            is_public=True,
        )
        author_herbert = Author(name="Frank Herbert")
        author_tolkien = Author(name="J. R. R. Tolkien")
        dune = Book(
            api_id="openlibrary:OL1W",
            source="openlibrary",
            title="Dune",
            publication_year=1965,
            total_pages=412,
        )
        hobbit = Book(
            api_id="openlibrary:OL2W",
            source="openlibrary",
            title="The Hobbit",
            publication_year=1937,
            total_pages=310,
        )
        self.db.add_all(
            [alice, bob, carol, author_herbert, author_tolkien, dune, hobbit]
        )
        self.db.flush()

        self.db.add_all(
            [
                BookAuthor(book_id=dune.id, author_id=author_herbert.id),
                BookAuthor(book_id=hobbit.id, author_id=author_tolkien.id),
                Library(
                    user_id=alice.id,
                    book_id=dune.id,
                    status=ReadingStatus.READING,
                    current_page=100,
                ),
                Library(
                    user_id=alice.id,
                    book_id=hobbit.id,
                    status=ReadingStatus.FINISHED,
                    current_page=310,
                ),
                Library(
                    user_id=bob.id,
                    book_id=dune.id,
                    status=ReadingStatus.FINISHED,
                    current_page=412,
                ),
                Library(
                    user_id=carol.id,
                    book_id=dune.id,
                    status=ReadingStatus.WANT_TO_READ,
                ),
                Review(
                    user_id=alice.id,
                    book_id=hobbit.id,
                    rating=5,
                    content="Unforgettable journey.",
                ),
                Review(
                    user_id=bob.id,
                    book_id=dune.id,
                    rating=4,
                    content="Private user review should not appear in public feed.",
                ),
            ]
        )
        self.db.commit()

        overview = self.service.get_overview(self.db, limit=6)

        # Stats
        self.assertEqual(overview.stats.total_readers, 2)  # alice & carol only
        self.assertEqual(overview.stats.total_books, 2)
        self.assertEqual(overview.stats.total_reviews, 2)
        self.assertEqual(overview.stats.currently_reading_now, 1)

        # Top rated: The Hobbit (5.0) before Dune (4.0)
        self.assertEqual(
            [item.title for item in overview.top_rated_books],
            ["The Hobbit", "Dune"],
        )
        self.assertEqual(overview.top_rated_books[0].average_rating, 5.0)
        self.assertEqual(overview.top_rated_books[0].author_names, ["J. R. R. Tolkien"])
        self.assertEqual(overview.top_rated_books[0].open_library_id, "OL2W")

        # Popular: Dune (3 readers) before The Hobbit (1 reader)
        self.assertEqual(
            [item.title for item in overview.popular_books],
            ["Dune", "The Hobbit"],
        )
        self.assertEqual(overview.popular_books[0].readers_count, 3)

        # Recent reviews: only Alice's (Bob is private)
        self.assertEqual(len(overview.recent_reviews), 1)
        self.assertEqual(overview.recent_reviews[0].username, "alice")
        self.assertEqual(overview.recent_reviews[0].book_title, "The Hobbit")

        # Readers: Alice and Carol only (Bob excluded), Alice first (more activity)
        self.assertEqual([r.username for r in overview.readers], ["alice", "carol"])
        self.assertEqual(overview.readers[0].books_count, 2)
        self.assertEqual(overview.readers[0].finished_count, 1)
        self.assertEqual(overview.readers[0].reviews_count, 1)
        self.assertEqual(overview.readers[0].currently_reading_title, "Dune")

        # Browse all four interactive sections + search filtering + privacy enforcement
        books_all = self.service.browse(self.db, section="books")
        self.assertEqual(books_all.total, 2)
        self.assertEqual({b.title for b in books_all.books}, {"Dune", "The Hobbit"})

        books_filtered = self.service.browse(self.db, section="books", query="tolkien")
        self.assertEqual(books_filtered.total, 1)
        self.assertEqual(books_filtered.books[0].title, "The Hobbit")

        readers_filtered = self.service.browse(self.db, section="readers", query="sci-fi")
        self.assertEqual(readers_filtered.total, 1)
        self.assertEqual(readers_filtered.readers[0].username, "alice")

        reviews_browse = self.service.browse(self.db, section="reviews")
        self.assertEqual(reviews_browse.total, 1)
        self.assertEqual(reviews_browse.reviews[0].username, "alice")

        reading_browse = self.service.browse(self.db, section="reading")
        self.assertEqual(reading_browse.total, 1)
        self.assertEqual(reading_browse.reading_now[0].username, "alice")
        self.assertEqual(reading_browse.reading_now[0].book_title, "Dune")
        self.assertEqual(reading_browse.reading_now[0].current_page, 100)


if __name__ == "__main__":
    unittest.main()

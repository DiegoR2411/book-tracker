import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

import app.models
from app.database.session import Base
from app.enums.reading_status import ReadingStatus
from app.exceptions.books import BookCatalogTimeoutError
from app.models.author import Author
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.review import Review
from app.models.user import User
from app.schemas.books import OpenLibraryBook
from app.services.recommendations import RecommendationService


class RecommendationServiceTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.service = RecommendationService()
        self.user = User(
            username="reader",
            email="reader@example.com",
            hashed_password="hash",
            favorite_genre="Fantasy",
        )
        self.db.add(self.user)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def _add_book_to_library(
        self,
        open_library_id: str,
        title: str,
        author_name: str,
        status: ReadingStatus,
        rating: int | None = None,
    ) -> Book:
        book = Book(
            api_id=f"openlibrary:{open_library_id}",
            source="openlibrary",
            title=title,
        )
        author = Author(name=author_name)
        self.db.add_all([book, author])
        self.db.flush()
        self.db.add(BookAuthor(book_id=book.id, author_id=author.id))
        self.db.add(Library(user_id=self.user.id, book_id=book.id, status=status))
        if rating is not None:
            self.db.add(Review(user_id=self.user.id, book_id=book.id, rating=rating))
        self.db.commit()
        return book

    def test_interleaves_rated_authors_and_favorite_genre_while_excluding_owned_books(self):
        self._add_book_to_library(
            "OL1W",
            "The Hobbit",
            "J. R. R. Tolkien",
            ReadingStatus.FINISHED,
            rating=5,
        )

        queries: list[str] = []

        def fake_search(query: str, _limit: int) -> list[OpenLibraryBook]:
            queries.append(query)
            if "Tolkien" in query:
                return [
                    OpenLibraryBook(
                        open_library_id="OL1W",
                        title="The Hobbit",
                        author_names=["J. R. R. Tolkien"],
                    ),
                    OpenLibraryBook(
                        open_library_id="OL2W",
                        title="The Silmarillion",
                        author_names=["J. R. R. Tolkien"],
                    ),
                    OpenLibraryBook(
                        open_library_id="OL3W",
                        title="Unfinished Tales",
                        author_names=["J. R. R. Tolkien"],
                    ),
                ]
            if "Fantasy" in query:
                return [
                    OpenLibraryBook(
                        open_library_id="OL4W",
                        title="The Name of the Wind",
                        author_names=["Patrick Rothfuss"],
                    ),
                    OpenLibraryBook(
                        open_library_id="OL2W",
                        title="The Silmarillion",
                        author_names=["J. R. R. Tolkien"],
                    ),
                ]
            return []

        response = self.service.get_recommendations(
            self.db,
            self.user,
            limit=4,
            search_fn=fake_search,
        )

        self.assertEqual(queries, ['author:"J. R. R. Tolkien"', 'subject:"Fantasy"'])
        self.assertEqual(response.based_on, ["J. R. R. Tolkien", "Fantasy"])
        self.assertEqual(
            [item.book.open_library_id for item in response.recommendations],
            ["OL2W", "OL4W", "OL3W"],
        )
        self.assertEqual(response.recommendations[0].source, "rated_author")
        self.assertEqual(response.recommendations[1].source, "favorite_genre")

    def test_dropped_or_low_rated_book_does_not_blacklist_author(self):
        self.user.favorite_genre = None
        self.db.commit()
        author = Author(name="Stephen King")
        book_bad = Book(
            api_id="openlibrary:OL10W",
            source="openlibrary",
            title="Weak Novel",
        )
        book_great = Book(
            api_id="openlibrary:OL11W",
            source="openlibrary",
            title="The Shining",
        )
        self.db.add_all([author, book_bad, book_great])
        self.db.flush()
        self.db.add_all(
            [
                BookAuthor(book_id=book_bad.id, author_id=author.id),
                BookAuthor(book_id=book_great.id, author_id=author.id),
                Library(
                    user_id=self.user.id,
                    book_id=book_bad.id,
                    status=ReadingStatus.DROPPED,
                ),
                Library(
                    user_id=self.user.id,
                    book_id=book_great.id,
                    status=ReadingStatus.FINISHED,
                ),
                Review(user_id=self.user.id, book_id=book_bad.id, rating=2),
                Review(user_id=self.user.id, book_id=book_great.id, rating=5),
            ]
        )
        self.db.commit()

        queries: list[str] = []

        def fake_search(query: str, _limit: int) -> list[OpenLibraryBook]:
            queries.append(query)
            if "Stephen King" in query:
                return [
                    OpenLibraryBook(
                        open_library_id="OL99W",
                        title="Misery",
                        author_names=["Stephen King"],
                    )
                ]
            return [
                OpenLibraryBook(
                    open_library_id="OL100W",
                    title="Crime and Punishment",
                    author_names=["Fyodor Dostoevsky"],
                )
            ]

        response = self.service.get_recommendations(
            self.db,
            self.user,
            limit=4,
            search_fn=fake_search,
        )

        self.assertEqual(queries, ['author:"Stephen King"', "subject:fiction"])
        self.assertEqual(response.recommendations[0].source, "rated_author")
        self.assertEqual(response.recommendations[0].book.title, "Misery")
        self.assertEqual(response.recommendations[1].source, "popular")
        self.assertEqual(
            response.recommendations[1].book.title,
            "Crime and Punishment",
        )

    def test_falls_back_to_popular_when_user_only_has_dropped_books(self):
        self.user.favorite_genre = None
        self.db.commit()
        self._add_book_to_library(
            "OL10W",
            "Dropped Book",
            "Some Author",
            ReadingStatus.DROPPED,
        )

        queries: list[str] = []

        def fake_search(query: str, _limit: int) -> list[OpenLibraryBook]:
            queries.append(query)
            return [
                OpenLibraryBook(
                    open_library_id="OL99W",
                    title="Fresh Pick",
                    author_names=["Someone New"],
                )
            ]

        response = self.service.get_recommendations(
            self.db,
            self.user,
            limit=3,
            search_fn=fake_search,
        )

        self.assertEqual(queries, ["subject:fiction"])
        self.assertEqual(response.recommendations[0].source, "popular")

    def test_partial_provider_timeout_still_returns_other_seeds_and_all_timeout_raises(self):
        self._add_book_to_library(
            "OL1W",
            "Dune",
            "Frank Herbert",
            ReadingStatus.READING,
        )

        def flaky_search(query: str, _limit: int) -> list[OpenLibraryBook]:
            if "Fantasy" in query:
                raise BookCatalogTimeoutError
            return [
                OpenLibraryBook(
                    open_library_id="OL2W",
                    title="Dune Messiah",
                    author_names=["Frank Herbert"],
                )
            ]

        response = self.service.get_recommendations(
            self.db,
            self.user,
            limit=3,
            search_fn=flaky_search,
        )
        self.assertEqual(
            [item.book.open_library_id for item in response.recommendations],
            ["OL2W"],
        )

        def always_timeout(_query: str, _limit: int) -> list[OpenLibraryBook]:
            raise BookCatalogTimeoutError

        with self.assertRaises(BookCatalogTimeoutError):
            self.service.get_recommendations(
                self.db,
                self.user,
                limit=3,
                search_fn=always_timeout,
            )


if __name__ == "__main__":
    unittest.main()

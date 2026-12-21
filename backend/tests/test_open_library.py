import io
import json
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from app.exceptions.books import (
    BookCatalogTimeoutError,
    BookCatalogUnavailableError,
    CatalogBookNotFoundError,
)
from app.integrations.open_library import (
    get_book,
    get_book_with_details,
    get_work_details,
    search_books,
)


class FakeResponse:
    def __init__(self, payload: bytes):
        self.payload = io.BytesIO(payload)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def read(self, size: int = -1) -> bytes:
        return self.payload.read(size)


class OpenLibrarySearchTests(unittest.TestCase):
    @patch("app.integrations.open_library.urlopen")
    def test_get_book_resolves_the_requested_work_from_open_library(self, urlopen):
        urlopen.return_value = FakeResponse(
            json.dumps(
                {
                    "docs": [
                        {
                            "key": "/works/OL123W",
                            "title": "The Hobbit",
                            "author_name": ["J. R. R. Tolkien"],
                        }
                    ]
                }
            ).encode()
        )

        book = get_book("OL123W")

        self.assertEqual(book.open_library_id, "OL123W")
        self.assertEqual(book.title, "The Hobbit")
        query = parse_qs(urlparse(urlopen.call_args.args[0].full_url).query)
        self.assertEqual(query["q"], ["key:/works/OL123W"])

    @patch("app.integrations.open_library.urlopen")
    def test_get_book_rejects_unknown_work_ids(self, urlopen):
        urlopen.return_value = FakeResponse(json.dumps({"docs": []}).encode())

        with self.assertRaises(CatalogBookNotFoundError):
            get_book("OL123W")

    @patch("app.integrations.open_library.urlopen")
    def test_search_maps_open_library_results(self, urlopen):
        urlopen.return_value = FakeResponse(
            json.dumps(
                {
                    "docs": [
                        {
                            "key": "/works/OL123W",
                            "title": "The Hobbit",
                            "author_name": ["J. R. R. Tolkien"],
                            "first_publish_year": 1937,
                            "cover_i": 42,
                            "isbn": ["9780000000000"],
                            "language": ["/languages/eng"],
                            "number_of_pages_median": 310,
                        },
                        {"key": "/authors/OL9A", "title": "Not a work"},
                    ]
                }
            ).encode()
        )

        results = search_books("the hobbit", limit=5)

        self.assertEqual(len(results), 1)
        self.assertEqual(results[0].open_library_id, "OL123W")
        self.assertEqual(results[0].author_names, ["J. R. R. Tolkien"])
        self.assertEqual(results[0].language, "eng")
        self.assertEqual(
            results[0].cover_url,
            "https://covers.openlibrary.org/b/id/42-M.jpg",
        )
        request = urlopen.call_args.args[0]
        query = parse_qs(urlparse(request.full_url).query)
        self.assertEqual(query["q"], ["the hobbit"])
        self.assertEqual(query["limit"], ["5"])
        self.assertTrue(request.get_header("User-agent").startswith("BookTracker/"))

    @patch("app.integrations.open_library.urlopen")
    def test_search_supports_genre_subject_and_spanish_aliases(self, urlopen):
        urlopen.return_value = FakeResponse(
            json.dumps(
                {
                    "docs": [
                        {
                            "key": "/works/OL555W",
                            "title": "Dune",
                            "author_name": ["Frank Herbert"],
                        }
                    ]
                }
            ).encode()
        )

        results = search_books(None, limit=8, subject="Ciencia ficción")
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0].title, "Dune")
        query = parse_qs(urlparse(urlopen.call_args.args[0].full_url).query)
        self.assertEqual(query["subject"], ["science fiction"])
        self.assertEqual(query["sort"], ["editions"])
        self.assertNotIn("q", query)

    @patch("app.integrations.open_library.urlopen")
    def test_search_rejects_malformed_provider_response(self, urlopen):
        urlopen.return_value = FakeResponse(b"not-json")

        with self.assertRaises(BookCatalogUnavailableError):
            search_books("the hobbit")

    @patch("app.integrations.open_library.urlopen")
    def test_search_surfaces_timeout(self, urlopen):
        urlopen.side_effect = TimeoutError

        with self.assertRaises(BookCatalogTimeoutError):
            search_books("the hobbit")

    @patch("app.integrations.open_library.urlopen")
    def test_get_work_details_parses_dict_description_and_filters_subjects(self, urlopen):
        urlopen.return_value = FakeResponse(
            json.dumps(
                {
                    "description": {
                        "type": "/type/text",
                        "value": "  In a hole in the ground there lived a hobbit.\r\n",
                    },
                    "subjects": [
                        "Fantasy",
                        "nyt:hardcover-fiction=2012-01-01",
                        "Accessible book",
                        "Adventure",
                        "fantasy",
                        "Middle Earth -- Fiction",
                    ],
                }
            ).encode()
        )

        details = get_work_details("OL27482W")

        self.assertEqual(
            details.description,
            "In a hole in the ground there lived a hobbit.",
        )
        self.assertEqual(details.subjects, ["Fantasy", "Adventure"])

    @patch("app.integrations.open_library.urlopen")
    def test_get_book_with_details_falls_back_when_work_endpoint_times_out(self, urlopen):
        urlopen.side_effect = [
            FakeResponse(
                json.dumps(
                    {
                        "docs": [
                            {
                                "key": "/works/OL27482W",
                                "title": "The Hobbit",
                                "author_name": ["J. R. R. Tolkien"],
                            }
                        ]
                    }
                ).encode()
            ),
            TimeoutError(),
        ]

        book, subjects = get_book_with_details("OL27482W")

        self.assertEqual(book.open_library_id, "OL27482W")
        self.assertIsNone(book.description)
        self.assertEqual(subjects, [])


if __name__ == "__main__":
    unittest.main()

import io
import json
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

import app.models
from app.database.session import Base
from app.enums.reading_status import ReadingStatus
from app.integrations.book_enrichment import enrich_book
from app.integrations.google_books import (
    GoogleBookMetadata,
    fetch_google_book_metadata,
)
from app.integrations.open_library import WorkDetails, get_work_details
from app.integrations.wikipedia import (
    WikipediaBookMetadata,
    fetch_wikipedia_book_metadata,
    normalize_search_title,
)
from app.models.book import Book
from app.models.library import Library
from app.models.user import User
from app.schemas.books import OpenLibraryBook
from app.services.library import LibraryService


class FakeResponse:
    def __init__(self, payload: bytes):
        self.payload = io.BytesIO(payload)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def read(self, size: int = -1) -> bytes:
        return self.payload.read(size)


class BookEnrichmentTests(unittest.TestCase):
    @patch("app.integrations.google_books.urlopen")
    def test_google_books_parses_html_description_https_cover_and_isbn13(self, urlopen):
        urlopen.return_value = FakeResponse(
            json.dumps(
                {
                    "items": [
                        {
                            "volumeInfo": {
                                "title": "El extranjero",
                                "authors": ["Albert Camus"],
                                "description": "<p>Meursault recibe un telegrama &amp; asiste al funeral.</p>",
                                "publishedDate": "1942-05-19",
                                "pageCount": 144,
                                "language": "es",
                                "categories": ["Fiction", "Philosophy"],
                                "imageLinks": {
                                    "thumbnail": "http://books.google.com/cover.jpg",
                                },
                                "industryIdentifiers": [
                                    {"type": "ISBN_10", "identifier": "8420674206"},
                                    {"type": "ISBN_13", "identifier": "9788420674209"},
                                ],
                            }
                        }
                    ]
                }
            ).encode()
        )

        metadata = fetch_google_book_metadata("El extranjero")

        self.assertIsNotNone(metadata)
        assert metadata is not None
        self.assertEqual(metadata.author_names, ["Albert Camus"])
        self.assertEqual(
            metadata.description,
            "Meursault recibe un telegrama & asiste al funeral.",
        )
        self.assertEqual(metadata.publication_year, 1942)
        self.assertEqual(metadata.total_pages, 144)
        self.assertEqual(metadata.isbn, "9788420674209")
        self.assertEqual(metadata.cover_url, "https://books.google.com/cover.jpg")
        self.assertEqual(metadata.subjects, ["Fiction", "Philosophy"])

    @patch("app.integrations.google_books.urlopen")
    def test_google_books_returns_none_on_network_failure(self, urlopen):
        urlopen.side_effect = TimeoutError()
        self.assertIsNone(fetch_google_book_metadata("El extranjero"))

    @patch("app.integrations.open_library.urlopen")
    def test_open_library_work_details_resolves_author_names_when_requested(self, urlopen):
        urlopen.side_effect = [
            FakeResponse(
                json.dumps(
                    {
                        "description": "Un clásico existencialista.",
                        "authors": [{"author": {"key": "/authors/OL124171A"}}],
                        "subjects": ["Existentialism"],
                    }
                ).encode()
            ),
            FakeResponse(json.dumps({"name": "Albert Camus"}).encode()),
        ]

        details = get_work_details("OL1230831W", resolve_authors=True)

        self.assertEqual(details.author_names, ["Albert Camus"])
        self.assertEqual(details.description, "Un clásico existencialista.")
        self.assertEqual(details.subjects, ["Existentialism"])

    def test_enrich_book_fills_only_missing_fields_and_skips_complete_books(self):
        incomplete = OpenLibraryBook(
            open_library_id="OL1230831W",
            title="El extranjero",
            author_names=[],
            publication_year=1942,
        )

        enriched, subjects = enrich_book(
            incomplete,
            subjects=[],
            fetch_fallback=lambda _t, _a, _i: GoogleBookMetadata(
                author_names=["Albert Camus"],
                description="Novela de Albert Camus.",
                publication_year=2020,
                total_pages=144,
                cover_url="https://books.google.com/cover.jpg",
                isbn="9788420674209",
                subjects=["Fiction"],
            ),
            fetch_wikipedia=lambda _t, _a, _l: None,
        )

        self.assertEqual(enriched.author_names, ["Albert Camus"])
        self.assertEqual(enriched.description, "Novela de Albert Camus.")
        self.assertEqual(enriched.publication_year, 1942)
        self.assertEqual(enriched.total_pages, 144)
        self.assertEqual(subjects, ["Fiction"])

        called = False

        def fail_if_called(*_args):
            nonlocal called
            called = True
            return None

        complete = OpenLibraryBook(
            open_library_id="OL27482W",
            title="The Hobbit",
            author_names=["J. R. R. Tolkien"],
            description="Already has synopsis.",
            publication_year=1937,
            cover_url="https://covers.openlibrary.org/b/id/1-M.jpg",
            isbn="9780000000000",
            total_pages=310,
        )
        enrich_book(
            complete,
            subjects=["Fantasy"],
            fetch_fallback=fail_if_called,
            fetch_wikipedia=fail_if_called,
        )
        self.assertFalse(called)

    @patch("app.integrations.wikipedia.urlopen")
    def test_wikipedia_extracts_book_synopsis_and_author_while_rejecting_non_books(self, urlopen):
        self.assertEqual(normalize_search_title("El extranjero. - 2012"), "El extranjero")

        urlopen.side_effect = [
            FakeResponse(
                json.dumps(
                    {
                        "query": {
                            "search": [
                                {"title": "Servicio en el Extranjero"},
                                {"title": "El extranjero"},
                            ]
                        }
                    }
                ).encode()
            ),
            FakeResponse(
                json.dumps(
                    {
                        "type": "standard",
                        "description": "organización austriaca",
                        "extract": "No es un libro.",
                    }
                ).encode()
            ),
            FakeResponse(
                json.dumps(
                    {
                        "type": "standard",
                        "description": "novela de Albert Camus",
                        "extract": "El extranjero es una novela publicada en 1942.",
                    }
                ).encode()
            ),
        ]

        wiki = fetch_wikipedia_book_metadata("El extranjero. - 2012")
        self.assertIsNotNone(wiki)
        assert wiki is not None
        self.assertEqual(wiki.author_names, ["Albert Camus"])
        self.assertEqual(
            wiki.description,
            "El extranjero es una novela publicada en 1942.",
        )

    @patch("app.integrations.wikipedia.urlopen")
    def test_wikipedia_matches_author_surnames_ignoring_accents(self, urlopen):
        urlopen.side_effect = [
            FakeResponse(
                json.dumps(
                    {"query": {"search": [{"title": "Los ojos de mi princesa"}]}}
                ).encode()
            ),
            FakeResponse(
                json.dumps(
                    {
                        "type": "standard",
                        "description": "Novela de 2004",
                        "extract": "Novela juvenil escrita por Carlos Cuauhtémoc Sánchez.",
                    }
                ).encode()
            ),
        ]

        wiki = fetch_wikipedia_book_metadata(
            "La fuerza de Sheccid",
            author_names=["Carlos C. Sanchez"],
        )
        self.assertIsNotNone(wiki)
        assert wiki is not None
        self.assertIn("Carlos Cuauhtémoc Sánchez", wiki.description or "")

    def test_library_enrich_entry_persists_missing_author_synopsis_and_syncs_finished_pages(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        try:
            with Session(engine) as db:
                user = User(
                    username="diego",
                    email="diego@example.com",
                    hashed_password="hash",
                )
                book = Book(
                    api_id="openlibrary:OL1230831W",
                    source="openlibrary",
                    title="El extranjero. - 2012",
                )
                db.add_all([user, book])
                db.flush()
                entry = Library(
                    user_id=user.id,
                    book_id=book.id,
                    status=ReadingStatus.FINISHED,
                    current_page=0,
                )
                db.add(entry)
                db.commit()

                service = LibraryService()
                detail = service.enrich_entry(
                    db,
                    user,
                    entry.id,
                    fetch_work_details=lambda *_args: WorkDetails(
                        description=None,
                        subjects=[],
                        author_names=[],
                    ),
                    fetch_fallback=lambda _t, _a, _i: GoogleBookMetadata(
                        total_pages=144,
                    ),
                    fetch_wikipedia=lambda _t, _a, _l: WikipediaBookMetadata(
                        author_names=["Albert Camus"],
                        description="Historia de Meursault en Argel.",
                    ),
                    fetch_sibling_pages=lambda _t, _a: None,
                )

                self.assertEqual(detail.book.author_names, ["Albert Camus"])
                self.assertEqual(
                    detail.book.description,
                    "Historia de Meursault en Argel.",
                )
                self.assertEqual(detail.book.total_pages, 144)
                self.assertEqual(detail.current_page, 144)
        finally:
            Base.metadata.drop_all(engine)
            engine.dispose()

    @patch("app.integrations.open_library.urlopen")
    def test_open_library_work_details_computes_median_pages_from_editions(self, urlopen):
        urlopen.side_effect = [
            FakeResponse(
                json.dumps(
                    {
                        "description": "Novela clásica.",
                        "subjects": ["Fiction"],
                    }
                ).encode()
            ),
            FakeResponse(
                json.dumps(
                    {
                        "entries": [
                            {"number_of_pages": 140},
                            {"number_of_pages": 192},
                            {"number_of_pages": 210},
                        ]
                    }
                ).encode()
            ),
        ]

        details = get_work_details("OL13707764W", resolve_pages=True)
        self.assertEqual(details.total_pages, 192)


if __name__ == "__main__":
    unittest.main()

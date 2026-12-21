import unittest
from unittest.mock import MagicMock

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.main import app, health


class RouteContractTests(unittest.TestCase):
    def test_documented_routes_are_registered_without_trailing_slashes(self):
        openapi_paths = app.openapi()["paths"]
        registered = {
            (method.upper(), path)
            for path, operations in openapi_paths.items()
            for method in operations
            if method.lower() in {"get", "post", "put", "patch", "delete"}
        }

        expected_routes = {
            ("GET", "/health"),
            ("POST", "/users"),
            ("GET", "/users/me"),
            ("PATCH", "/users/me"),
            ("POST", "/users/me/password"),
            ("GET", "/users/{username}"),
            ("POST", "/auth/login"),
            ("POST", "/auth/refresh"),
            ("POST", "/auth/logout"),
            ("POST", "/auth/forgot-password"),
            ("POST", "/auth/reset-password"),
            ("GET", "/books/search"),
            ("GET", "/books/{open_library_id}"),
            ("GET", "/community"),
            ("GET", "/community/browse"),
            ("GET", "/library"),
            ("GET", "/library/page"),
            ("POST", "/library"),
            ("POST", "/library/import"),
            ("GET", "/library/{entry_id}"),
            ("PATCH", "/library/{entry_id}"),
            ("PATCH", "/library/{entry_id}/progress"),
            ("PATCH", "/library/{entry_id}/dates"),
            ("POST", "/library/{entry_id}/reread"),
            ("POST", "/library/{entry_id}/enrich"),
            ("PUT", "/library/{entry_id}/shelves"),
            ("GET", "/library/{entry_id}/notes"),
            ("POST", "/library/{entry_id}/notes"),
            ("PATCH", "/library/{entry_id}/notes/{note_id}"),
            ("DELETE", "/library/{entry_id}/notes/{note_id}"),
            ("DELETE", "/library/{entry_id}"),
            ("GET", "/shelves"),
            ("POST", "/shelves"),
            ("PATCH", "/shelves/{shelf_id}"),
            ("DELETE", "/shelves/{shelf_id}"),
            ("GET", "/recommendations"),
            ("GET", "/books/{book_id}/reviews"),
            ("POST", "/books/{book_id}/reviews"),
            ("PUT", "/books/{book_id}/reviews/{review_id}"),
            ("DELETE", "/books/{book_id}/reviews/{review_id}"),
        }

        self.assertTrue(
            expected_routes.issubset(registered),
            f"Missing routes: {sorted(expected_routes - registered)}",
        )
        self.assertNotIn("/users/", openapi_paths)
        self.assertNotIn("/library/", openapi_paths)
        self.assertNotIn("/books/{book_id}/reviews/", openapi_paths)

        self.assertIn("201", openapi_paths["/users"]["post"]["responses"])

        library_params = {
            param["name"] for param in openapi_paths["/library"]["get"].get("parameters", [])
        }
        self.assertTrue(
            {"status", "re_read", "shelf_id", "q", "sort", "limit", "offset"}.issubset(
                library_params
            )
        )

        review_params = {
            param["name"]
            for param in openapi_paths["/books/{book_id}/reviews"]["get"].get(
                "parameters",
                [],
            )
        }
        self.assertTrue({"limit", "offset"}.issubset(review_params))

        recommendation_params = {
            param["name"]
            for param in openapi_paths["/recommendations"]["get"].get(
                "parameters",
                [],
            )
        }
        self.assertIn("limit", recommendation_params)

    def test_health_endpoint_reports_ok_when_database_is_reachable(self):
        engine = create_engine("sqlite://")
        try:
            with Session(engine) as db:
                self.assertEqual(health(db), {"status": "ok"})
        finally:
            engine.dispose()

    def test_health_endpoint_returns_503_when_database_is_unreachable(self):
        db = MagicMock(spec=Session)
        db.execute.side_effect = OperationalError("SELECT 1", {}, Exception("down"))

        with self.assertRaises(HTTPException) as context:
            health(db)

        self.assertEqual(context.exception.status_code, 503)

    def test_catalog_book_preview_backfills_description_and_returns_reviews(self):
        from unittest.mock import patch

        import app.models
        from app.database.session import Base
        from app.integrations.open_library import WorkDetails
        from app.models.book import Book
        from app.models.library import Library
        from app.models.review import Review
        from app.models.user import User
        from app.routers.books import get_catalog_book_preview

        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        try:
            with Session(engine) as db:
                user = User(
                    username="reader",
                    email="reader@example.com",
                    hashed_password="hash",
                )
                book = Book(
                    api_id="openlibrary:OL27482W",
                    source="openlibrary",
                    title="The Hobbit",
                    description=None,
                )
                db.add_all([user, book])
                db.flush()
                entry = Library(user_id=user.id, book_id=book.id)
                review = Review(
                    user_id=user.id,
                    book_id=book.id,
                    rating=5,
                    content="A classic adventure.",
                )
                db.add_all([entry, review])
                db.commit()

                from app.services.library import LibraryService

                with (
                    patch(
                        "app.routers.books.get_work_details",
                        return_value=WorkDetails(
                            description="Bilbo embarks on a quest.",
                            subjects=["Fantasy"],
                        ),
                    ),
                    patch(
                        "app.routers.books.fetch_google_book_metadata",
                        return_value=None,
                    ),
                    patch(
                        "app.routers.books.fetch_wikipedia_book_metadata",
                        return_value=None,
                    ),
                    patch(
                        "app.routers.books.find_sibling_work_pages",
                        return_value=None,
                    ),
                ):
                    preview = get_catalog_book_preview(
                        "OL27482W",
                        db,
                        user,
                        LibraryService(),
                    )

                self.assertEqual(preview.description, "Bilbo embarks on a quest.")
                self.assertEqual(preview.subjects, ["Fantasy"])
                self.assertTrue(preview.in_library)
                self.assertEqual(preview.library_entry_id, entry.id)
                self.assertEqual(preview.average_rating, 5.0)
                self.assertEqual(preview.review_count, 1)
                self.assertEqual(preview.reviews[0].content, "A classic adventure.")
                self.assertEqual(
                    db.get(Book, book.id).description,
                    "Bilbo embarks on a quest.",
                )
        finally:
            Base.metadata.drop_all(engine)
            engine.dispose()


if __name__ == "__main__":
    unittest.main()

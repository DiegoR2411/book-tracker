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
            ("POST", "/auth/login"),
            ("GET", "/books/search"),
            ("GET", "/library"),
            ("POST", "/library"),
            ("GET", "/library/{entry_id}"),
            ("PATCH", "/library/{entry_id}"),
            ("PATCH", "/library/{entry_id}/progress"),
            ("PATCH", "/library/{entry_id}/dates"),
            ("DELETE", "/library/{entry_id}"),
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
        self.assertTrue({"status", "limit", "offset"}.issubset(library_params))

        review_params = {
            param["name"]
            for param in openapi_paths["/books/{book_id}/reviews"]["get"].get(
                "parameters",
                [],
            )
        }
        self.assertTrue({"limit", "offset"}.issubset(review_params))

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


if __name__ == "__main__":
    unittest.main()

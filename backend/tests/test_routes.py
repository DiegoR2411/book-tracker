import unittest

from app.main import app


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


if __name__ == "__main__":
    unittest.main()

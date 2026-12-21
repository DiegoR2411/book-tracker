import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

from app.core.config import Settings
from app.core.rate_limit import (
    SlidingWindowRateLimiter,
    get_client_ip,
    limiter,
    rate_limit,
)


def _base_settings_kwargs(**overrides):
    data = {
        "db_user": "book_tracker",
        "db_password": "a-strong-unique-password-123",
        "db_host": "localhost",
        "db_port": 5432,
        "db_name": "book_tracker",
        "secret_key": "a" * 40,
    }
    data.update(overrides)
    return data


def _fake_request(host: str = "127.0.0.1", forwarded_for: str | None = None):
    headers = {"x-forwarded-for": forwarded_for} if forwarded_for else {}
    return SimpleNamespace(
        client=SimpleNamespace(host=host),
        headers=headers,
    )


class ProductionConfigValidationTests(unittest.TestCase):
    def test_production_rejects_short_or_placeholder_secret_key(self):
        with self.assertRaises(ValidationError):
            Settings(
                _env_file=None,
                **_base_settings_kwargs(app_env="production", secret_key="short"),
            )

        with self.assertRaises(ValidationError):
            Settings(
                _env_file=None,
                **_base_settings_kwargs(
                    app_env="production",
                    secret_key="replace-with-a-long-random-secret",
                ),
            )

    def test_production_rejects_default_database_password(self):
        with self.assertRaises(ValidationError):
            Settings(
                _env_file=None,
                **_base_settings_kwargs(
                    app_env="production",
                    db_password="change-me",
                ),
            )

    def test_production_accepts_strong_credentials_and_dev_allows_test_keys(self):
        prod = Settings(
            _env_file=None,
            **_base_settings_kwargs(app_env="production"),
        )
        self.assertEqual(prod.app_env, "production")

        dev = Settings(
            _env_file=None,
            **_base_settings_kwargs(
                app_env="development",
                secret_key="test",
                db_password="change-me",
            ),
        )
        self.assertEqual(dev.app_env, "development")

    def test_database_url_normalizes_driver_and_preserves_sslmode(self):
        cfg = Settings(
            _env_file=None,
            app_env="production",
            database_url="postgres://reader:very-strong-password-42@ep-demo.neon.tech/neondb?sslmode=require",
            secret_key="a" * 40,
        )
        url = cfg.build_database_url()
        self.assertEqual(url.drivername, "postgresql+psycopg")
        self.assertEqual(url.host, "ep-demo.neon.tech")
        self.assertEqual(url.query.get("sslmode"), "require")

        with self.assertRaises(ValidationError):
            Settings(
                _env_file=None,
                app_env="production",
                database_url="postgresql://reader:password@ep-demo.neon.tech/neondb",
                secret_key="a" * 40,
            )

        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(ValidationError):
                Settings(
                    _env_file=None,
                    app_env="development",
                    secret_key="test",
                )

    def test_resend_email_provider_sends_https_request(self):
        from app.integrations.email import send_password_reset_email

        class _DummyResponse:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return b'{"id":"email_123"}'

        captured = {}

        def _fake_urlopen(request, timeout=10):
            captured["url"] = request.full_url
            captured["auth"] = request.headers.get("Authorization")
            captured["body"] = request.data.decode("utf-8")
            return _DummyResponse()

        with (
            patch("app.integrations.email.settings.resend_api_key", "re_test_key"),
            patch("app.integrations.email.settings.smtp_from_email", "no-reply@booktracker.app"),
            patch("app.integrations.email.urlopen", side_effect=_fake_urlopen),
        ):
            send_password_reset_email("reader@example.com", "reset-token-abc")

        self.assertEqual(captured["url"], "https://api.resend.com/emails")
        self.assertEqual(captured["auth"], "Bearer re_test_key")
        self.assertIn("reset-token-abc", captured["body"])


class RateLimiterTests(unittest.TestCase):
    def tearDown(self):
        limiter.reset()

    def test_sliding_window_enforces_limit_and_resets_after_window(self):
        now = 100.0
        rl = SlidingWindowRateLimiter(clock=lambda: now)

        self.assertEqual(rl.check("login", "1.2.3.4", 2, 60), (True, 0))
        self.assertEqual(rl.check("login", "1.2.3.4", 2, 60), (True, 0))
        allowed, retry_after = rl.check("login", "1.2.3.4", 2, 60)
        self.assertFalse(allowed)
        self.assertGreaterEqual(retry_after, 1)

        # Different IP or scope stays unaffected
        self.assertEqual(rl.check("login", "5.6.7.8", 2, 60), (True, 0))
        self.assertEqual(rl.check("search", "1.2.3.4", 2, 60), (True, 0))

        # After window expires, requests are allowed again
        now += 61.0
        self.assertEqual(rl.check("login", "1.2.3.4", 2, 60), (True, 0))

    def test_get_client_ip_only_trusts_forwarded_header_when_enabled(self):
        req = _fake_request(host="10.0.0.2", forwarded_for="203.0.113.9, 10.0.0.1")

        self.assertEqual(get_client_ip(req, trust_proxy_headers=False), "10.0.0.2")
        self.assertEqual(get_client_ip(req, trust_proxy_headers=True), "203.0.113.9")

    def test_rate_limit_dependency_raises_429_with_retry_after(self):
        limiter.reset()
        dep = rate_limit("test_scope", max_requests=1, window_seconds=30)
        req = _fake_request(host="198.51.100.10")

        with patch("app.core.rate_limit.settings.rate_limit_enabled", True):
            dep(req)
            with self.assertRaises(HTTPException) as exc_info:
                dep(req)

        self.assertEqual(exc_info.exception.status_code, 429)
        self.assertIn("Retry-After", exc_info.exception.headers)


class SecurityAndValidationHardeningTests(unittest.TestCase):
    def test_config_rejects_unsafe_jwt_algorithms(self):
        with self.assertRaises(ValidationError):
            Settings(
                _env_file=None,
                **_base_settings_kwargs(algorithm="none"),
            )

    def test_user_and_login_schemas_forbid_extra_fields_and_invalid_usernames(self):
        from app.schemas.auth import LoginRequest
        from app.schemas.users import UserCreate

        with self.assertRaises(ValidationError):
            UserCreate(
                username="bad/name",
                email="user@example.com",
                password="password123",
            )

        with self.assertRaises(ValidationError):
            UserCreate(
                username="has space",
                email="user@example.com",
                password="password123",
            )

        with self.assertRaises(ValidationError):
            UserCreate(
                username="valid_user",
                email="user@example.com",
                password="password123",
                is_admin=True,  # type: ignore[call-arg]
            )

        with self.assertRaises(ValidationError):
            LoginRequest(
                email="user@example.com",
                password="password123",
                extra_field="unexpected",  # type: ignore[call-arg]
            )

    def test_search_escapes_like_wildcards(self):
        from sqlalchemy import create_engine
        from sqlalchemy.orm import Session

        import app.models  # noqa: F401
        from app.database.session import Base
        from app.models.book import Book
        from app.models.library import Library
        from app.models.user import User
        from app.services.community import CommunityService
        from app.services.library import LibraryService

        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        try:
            with Session(engine) as db:
                user = User(
                    username="reader",
                    email="reader@example.com",
                    hashed_password="hash",
                )
                book_normal = Book(
                    api_id="openlibrary:OL1W",
                    source="openlibrary",
                    title="Normal Book",
                )
                book_percent = Book(
                    api_id="openlibrary:OL2W",
                    source="openlibrary",
                    title="100% Pure Fiction",
                )
                db.add_all([user, book_normal, book_percent])
                db.flush()
                db.add_all(
                    [
                        Library(user_id=user.id, book_id=book_normal.id),
                        Library(user_id=user.id, book_id=book_percent.id),
                    ]
                )
                db.commit()

                # Literal '%' should only match the book containing '%', not all books
                lib_page = LibraryService().list_entries_page(db, user, query="%")
                self.assertEqual(lib_page.total, 1)
                self.assertEqual(lib_page.items[0].book.title, "100% Pure Fiction")

                comm_books = CommunityService().browse(db, section="books", query="%")
                self.assertEqual(comm_books.total, 1)
                self.assertEqual(comm_books.books[0].title, "100% Pure Fiction")
        finally:
            Base.metadata.drop_all(engine)
            engine.dispose()

    def test_all_protected_endpoints_require_authentication(self):
        from app.main import app

        openapi_paths = app.openapi()["paths"]
        public_routes = {
            ("GET", "/"),
            ("GET", "/health"),
            ("POST", "/users"),
            ("POST", "/auth/login"),
            ("POST", "/auth/refresh"),
            ("POST", "/auth/logout"),
            ("POST", "/auth/forgot-password"),
            ("POST", "/auth/reset-password"),
        }

        for path, operations in openapi_paths.items():
            for method, operation in operations.items():
                method_upper = method.upper()
                if method_upper not in {"GET", "POST", "PUT", "PATCH", "DELETE"}:
                    continue
                if (method_upper, path) in public_routes:
                    continue
                self.assertIn(
                    "security",
                    operation,
                    f"Route {method_upper} {path} is missing authentication security dependency",
                )


if __name__ == "__main__":
    unittest.main()

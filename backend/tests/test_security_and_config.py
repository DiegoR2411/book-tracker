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


if __name__ == "__main__":
    unittest.main()

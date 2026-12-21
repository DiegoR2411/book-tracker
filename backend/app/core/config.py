from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url

INSECURE_PLACEHOLDER_SECRETS = {
    "replace-with-a-long-random-secret",
    "change-me",
    "secret",
    "test",
}

WEAK_DB_PASSWORDS = {"", "change-me", "postgres", "password"}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["development", "test", "production"] = "development"
    enable_docs: bool = True

    database_url: str | None = None
    db_user: str | None = None
    db_password: str | None = None
    db_host: str | None = None
    db_port: int | None = None
    db_name: str | None = None
    db_echo: bool = False

    secret_key: str
    algorithm: Literal["HS256", "HS384", "HS512"] = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 30
    password_reset_expire_minutes: int = 30
    frontend_base_url: str = "http://localhost:5173"
    resend_api_key: str | None = None
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    smtp_use_tls: bool = True
    google_books_api_key: str | None = None
    rate_limit_enabled: bool = True
    trust_proxy_headers: bool = False
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    def build_database_url(self) -> URL:
        if self.database_url and self.database_url.strip():
            raw = self.database_url.strip()
            if raw.startswith("postgres://"):
                raw = "postgresql+psycopg://" + raw[len("postgres://") :]
            elif raw.startswith("postgresql://"):
                raw = "postgresql+psycopg://" + raw[len("postgresql://") :]
            return make_url(raw)

        return URL.create(
            drivername="postgresql+psycopg",
            username=self.db_user,
            password=self.db_password,
            host=self.db_host,
            port=int(self.db_port) if self.db_port is not None else 5432,
            database=self.db_name,
        )

    @model_validator(mode="after")
    def validate_database_and_security(self):
        has_url = bool(self.database_url and self.database_url.strip())
        if has_url:
            parsed = self.build_database_url()
            effective_password = (parsed.password or "").strip().lower()
        else:
            missing = [
                name
                for name, value in (
                    ("DB_USER", self.db_user),
                    ("DB_PASSWORD", self.db_password),
                    ("DB_HOST", self.db_host),
                    ("DB_PORT", self.db_port),
                    ("DB_NAME", self.db_name),
                )
                if value is None or (isinstance(value, str) and not value.strip())
            ]
            if missing:
                raise ValueError(
                    "Set DATABASE_URL or all database variables: " + ", ".join(missing)
                )
            effective_password = (self.db_password or "").strip().lower()

        if self.app_env != "production":
            return self

        if (
            len(self.secret_key.strip()) < 32
            or self.secret_key.strip().lower() in INSECURE_PLACEHOLDER_SECRETS
        ):
            raise ValueError(
                "SECRET_KEY must be a random string of at least 32 characters in production"
            )

        if effective_password in WEAK_DB_PASSWORDS:
            raise ValueError(
                "DB_PASSWORD must be replaced with a strong password in production"
            )

        return self


settings = Settings()

from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

INSECURE_PLACEHOLDER_SECRETS = {
    "replace-with-a-long-random-secret",
    "change-me",
    "secret",
    "test",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["development", "test", "production"] = "development"
    enable_docs: bool = True

    db_user: str
    db_password: str
    db_host: str
    db_port: int
    db_name: str
    db_echo: bool = False

    secret_key: str
    algorithm: Literal["HS256", "HS384", "HS512"] = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 30
    password_reset_expire_minutes: int = 30
    frontend_base_url: str = "http://localhost:5173"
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

    @model_validator(mode="after")
    def validate_production_security(self):
        if self.app_env != "production":
            return self

        if (
            len(self.secret_key.strip()) < 32
            or self.secret_key.strip().lower() in INSECURE_PLACEHOLDER_SECRETS
        ):
            raise ValueError(
                "SECRET_KEY must be a random string of at least 32 characters in production"
            )

        if self.db_password.strip().lower() in {"", "change-me", "postgres", "password"}:
            raise ValueError(
                "DB_PASSWORD must be replaced with a strong password in production"
            )

        return self


settings = Settings()

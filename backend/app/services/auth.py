from collections.abc import Callable
from datetime import datetime, timedelta, timezone
import hashlib
import secrets

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.exceptions.auth import (
    InvalidCredentialsError,
    InvalidRefreshTokenError,
    InvalidResetTokenError,
)
from app.integrations.email import send_password_reset_email
from app.models.auth_token import PasswordResetToken, RefreshToken
from app.models.user import User
from app.schemas.auth import (
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    RefreshTokenRequest,
    ResetPasswordRequest,
    TokenResponse,
)
from app.utils.jwt import create_access_token
from app.utils.password import hash_password, verify_password

FORGOT_PASSWORD_GENERIC_MESSAGE = (
    "If an account exists for that email, password reset instructions have been sent."
)


class AuthService:
    def login(self, db: Session, login_data: LoginRequest) -> TokenResponse:
        normalized_email = login_data.email.strip().lower()
        user = db.scalar(select(User).where(User.email == normalized_email))
        if not user or not verify_password(login_data.password, user.hashed_password):
            raise InvalidCredentialsError()

        access_token = create_access_token(user.id)
        refresh_token = self._issue_refresh_token(db, user.id)
        db.commit()
        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
        )

    def refresh(self, db: Session, request: RefreshTokenRequest) -> TokenResponse:
        token_hash = _hash_opaque_token(request.refresh_token)
        stored = db.scalar(
            select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        )
        if stored is None:
            raise InvalidRefreshTokenError()

        now = datetime.now(timezone.utc)

        # Replay of an already-revoked refresh token indicates potential theft:
        # revoke all remaining active refresh tokens for this user.
        if stored.revoked_at is not None:
            self._revoke_all_user_refresh_tokens(db, stored.user_id, now)
            db.commit()
            raise InvalidRefreshTokenError()

        if _as_utc(stored.expires_at) <= now:
            stored.revoked_at = now
            db.commit()
            raise InvalidRefreshTokenError()

        user = db.get(User, stored.user_id)
        if user is None:
            raise InvalidRefreshTokenError()

        stored.revoked_at = now
        access_token = create_access_token(user.id)
        new_refresh_token = self._issue_refresh_token(db, user.id)
        db.commit()

        return TokenResponse(
            access_token=access_token,
            refresh_token=new_refresh_token,
            token_type="bearer",
        )

    def logout(self, db: Session, request: RefreshTokenRequest) -> None:
        token_hash = _hash_opaque_token(request.refresh_token)
        stored = db.scalar(
            select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        )
        if stored is not None and stored.revoked_at is None:
            stored.revoked_at = datetime.now(timezone.utc)
            db.commit()

    def request_password_reset(
        self,
        db: Session,
        request: ForgotPasswordRequest,
        email_sender: Callable[[str, str], None] = send_password_reset_email,
    ) -> ForgotPasswordResponse:
        user = db.scalar(select(User).where(User.email == request.email))
        if user is None:
            return ForgotPasswordResponse(message=FORGOT_PASSWORD_GENERIC_MESSAGE)

        now = datetime.now(timezone.utc)
        # Invalidate any previously issued unused reset tokens for this user
        db.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=now)
        )

        raw_token = secrets.token_urlsafe(48)
        reset_record = PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_opaque_token(raw_token),
            expires_at=now + timedelta(minutes=settings.password_reset_expire_minutes),
        )
        db.add(reset_record)
        db.commit()

        email_sender(user.email, raw_token)

        dev_token = (
            raw_token
            if settings.app_env == "development"
            and not settings.smtp_host
            and not settings.resend_api_key
            else None
        )
        return ForgotPasswordResponse(
            message=FORGOT_PASSWORD_GENERIC_MESSAGE,
            dev_reset_token=dev_token,
        )

    def reset_password(self, db: Session, request: ResetPasswordRequest) -> None:
        token_hash = _hash_opaque_token(request.token)
        stored = db.scalar(
            select(PasswordResetToken).where(
                PasswordResetToken.token_hash == token_hash
            )
        )
        now = datetime.now(timezone.utc)
        if (
            stored is None
            or stored.used_at is not None
            or _as_utc(stored.expires_at) <= now
        ):
            raise InvalidResetTokenError()

        user = db.get(User, stored.user_id)
        if user is None:
            raise InvalidResetTokenError()

        user.hashed_password = hash_password(request.new_password)
        stored.used_at = now
        self._revoke_all_user_refresh_tokens(db, user.id, now)
        db.commit()

    def _issue_refresh_token(self, db: Session, user_id: int) -> str:
        raw_token = secrets.token_urlsafe(48)
        now = datetime.now(timezone.utc)
        db.add(
            RefreshToken(
                user_id=user_id,
                token_hash=_hash_opaque_token(raw_token),
                expires_at=now + timedelta(days=settings.refresh_token_expire_days),
            )
        )
        return raw_token

    def _revoke_all_user_refresh_tokens(
        self,
        db: Session,
        user_id: int,
        now: datetime,
    ) -> None:
        db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )


def _hash_opaque_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)

import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import jwt
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import app.models
from app.core.config import settings
from app.database.session import Base
from app.dependencies.auth import get_current_user
from app.enums.reading_status import ReadingStatus
from app.exceptions.auth import InvalidCredentialsError
from app.exceptions.users import (
    EmailAlreadyExistsError,
    UsernameAlreadyExistsError,
    UserNotFoundError,
)
from app.models.book import Book
from app.models.library import Library
from app.models.review import Review
from app.models.user import User
from app.schemas.auth import LoginRequest
from app.schemas.users import (
    UserCreate,
    UserPasswordChangeRequest,
    UserProfileUpdateRequest,
)
from app.services.auth import AuthService
from app.services.users import UserService
from app.utils.jwt import create_access_token, decode_access_token
from app.utils.password import hash_password, verify_password


class PasswordAndJwtTests(unittest.TestCase):
    def test_password_hashing_and_verification(self):
        hashed = hash_password("super-secret-password")

        self.assertNotEqual(hashed, "super-secret-password")
        self.assertTrue(verify_password("super-secret-password", hashed))
        self.assertFalse(verify_password("wrong-password", hashed))
        self.assertFalse(verify_password("super-secret-password", "not-a-bcrypt-hash"))

    def test_jwt_create_decode_and_reject_invalid_or_expired_tokens(self):
        token = create_access_token(42)
        payload = decode_access_token(token)
        self.assertEqual(payload["sub"], "42")

        with self.assertRaises(jwt.InvalidTokenError):
            decode_access_token(f"{token}tampered")

        expired = jwt.encode(
            {"sub": "42", "exp": datetime.now(timezone.utc) - timedelta(minutes=1)},
            settings.secret_key,
            algorithm=settings.algorithm,
        )
        with self.assertRaises(jwt.ExpiredSignatureError):
            decode_access_token(expired)


class AuthAndUserServiceTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.user_service = UserService()
        self.auth_service = AuthService()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_create_user_normalizes_email_and_rejects_duplicates(self):
        user = self.user_service.create_user(
            self.db,
            UserCreate(
                username="reader",
                email="Reader@Example.COM",
                password="password123",
            ),
        )

        self.assertEqual(user.email, "reader@example.com")
        self.assertTrue(verify_password("password123", user.hashed_password))

        with self.assertRaises(UsernameAlreadyExistsError):
            self.user_service.create_user(
                self.db,
                UserCreate(
                    username="reader",
                    email="other@example.com",
                    password="password123",
                ),
            )

        with self.assertRaises(EmailAlreadyExistsError):
            self.user_service.create_user(
                self.db,
                UserCreate(
                    username="another-reader",
                    email="READER@example.com",
                    password="password123",
                ),
            )

    def test_create_user_maps_commit_integrity_error_to_domain_error(self):
        self.user_service.create_user(
            self.db,
            UserCreate(
                username="reader",
                email="reader@example.com",
                password="password123",
            ),
        )

        original_scalar = self.db.scalar
        call_count = 0

        def race_scalar(statement, *args, **kwargs):
            nonlocal call_count
            call_count += 1
            if call_count <= 2:
                return None
            return original_scalar(statement, *args, **kwargs)

        with patch.object(self.db, "scalar", side_effect=race_scalar):
            with self.assertRaises(UsernameAlreadyExistsError):
                self.user_service.create_user(
                    self.db,
                    UserCreate(
                        username="reader",
                        email="fresh@example.com",
                        password="password123",
                    ),
                )

    def test_login_authenticates_case_insensitively_and_rejects_bad_credentials(self):
        user = self.user_service.create_user(
            self.db,
            UserCreate(
                username="reader",
                email="reader@example.com",
                password="password123",
            ),
        )

        token_response = self.auth_service.login(
            self.db,
            LoginRequest(email="READER@EXAMPLE.COM", password="password123"),
        )
        self.assertEqual(token_response.token_type, "bearer")
        self.assertEqual(
            decode_access_token(token_response.access_token)["sub"],
            str(user.id),
        )

        with self.assertRaises(InvalidCredentialsError):
            self.auth_service.login(
                self.db,
                LoginRequest(email="reader@example.com", password="wrong-password"),
            )

        with self.assertRaises(InvalidCredentialsError):
            self.auth_service.login(
                self.db,
                LoginRequest(email="missing@example.com", password="password123"),
            )

    def test_get_current_user_resolves_valid_token_and_rejects_invalid_ones(self):
        user = self.user_service.create_user(
            self.db,
            UserCreate(
                username="reader",
                email="reader@example.com",
                password="password123",
            ),
        )
        token = create_access_token(user.id)

        resolved = get_current_user(
            credentials=HTTPAuthorizationCredentials(
                scheme="Bearer",
                credentials=token,
            ),
            db=self.db,
        )
        self.assertEqual(resolved.id, user.id)

        with self.assertRaises(HTTPException) as missing:
            get_current_user(credentials=None, db=self.db)
        self.assertEqual(missing.exception.status_code, 401)

        with self.assertRaises(HTTPException) as bad_token:
            get_current_user(
                credentials=HTTPAuthorizationCredentials(
                    scheme="Bearer",
                    credentials="not-a-jwt",
                ),
                db=self.db,
            )
        self.assertEqual(bad_token.exception.status_code, 401)

        unknown_user_token = create_access_token(99999)
        with self.assertRaises(HTTPException) as unknown_user:
            get_current_user(
                credentials=HTTPAuthorizationCredentials(
                    scheme="Bearer",
                    credentials=unknown_user_token,
                ),
                db=self.db,
            )
        self.assertEqual(unknown_user.exception.status_code, 401)

        non_numeric_sub = jwt.encode(
            {"sub": "not-an-int", "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
            settings.secret_key,
            algorithm=settings.algorithm,
        )
        with self.assertRaises(HTTPException) as bad_sub:
            get_current_user(
                credentials=HTTPAuthorizationCredentials(
                    scheme="Bearer",
                    credentials=non_numeric_sub,
                ),
                db=self.db,
            )
        self.assertEqual(bad_sub.exception.status_code, 401)

    def test_profile_update_stats_and_public_visibility(self):
        alice = self.user_service.create_user(
            self.db,
            UserCreate(
                username="alice",
                email="alice@example.com",
                password="password123",
            ),
        )
        bob = self.user_service.create_user(
            self.db,
            UserCreate(
                username="bob",
                email="bob@example.com",
                password="password123",
            ),
        )

        book_one = Book(
            api_id="openlibrary:OL1W",
            source="openlibrary",
            title="Dune",
            total_pages=412,
        )
        book_two = Book(
            api_id="openlibrary:OL2W",
            source="openlibrary",
            title="The Hobbit",
            total_pages=310,
        )
        self.db.add_all([book_one, book_two])
        self.db.flush()
        today = datetime.now(timezone.utc).date()
        self.db.add_all(
            [
                Library(
                    user_id=alice.id,
                    book_id=book_one.id,
                    status=ReadingStatus.READING,
                    current_page=150,
                    start_date=today,
                ),
                Library(
                    user_id=alice.id,
                    book_id=book_two.id,
                    status=ReadingStatus.FINISHED,
                    current_page=310,
                    start_date=today,
                    finish_date=today,
                ),
                Review(
                    user_id=alice.id,
                    book_id=book_two.id,
                    rating=5,
                    content="Timeless fantasy",
                ),
            ]
        )
        self.db.commit()

        updated = self.user_service.update_profile(
            self.db,
            alice,
            UserProfileUpdateRequest(
                display_name="  Alice Reader  ",
                bio="  Science fiction & fantasy fan  ",
                favorite_genre="Sci-Fi",
                annual_reading_goal=24,
            ),
        )
        self.assertEqual(updated.display_name, "Alice Reader")
        self.assertEqual(updated.bio, "Science fiction & fantasy fan")
        self.assertEqual(updated.favorite_genre, "Sci-Fi")
        self.assertEqual(updated.annual_reading_goal, 24)
        self.assertTrue(updated.is_public)
        self.assertEqual(updated.stats.total_books, 2)
        self.assertEqual(updated.stats.reading, 1)
        self.assertEqual(updated.stats.finished, 1)
        self.assertEqual(updated.stats.finished_this_year, 1)
        self.assertEqual(updated.stats.total_pages_read, 460)
        self.assertEqual(updated.stats.total_reviews, 1)
        self.assertEqual(updated.stats.average_rating, 5.0)

        with self.assertRaises(UsernameAlreadyExistsError):
            self.user_service.update_profile(
                self.db,
                alice,
                UserProfileUpdateRequest(username="bob"),
            )

        public_view = self.user_service.get_public_profile(self.db, bob, "alice")
        self.assertEqual(public_view.username, "alice")
        self.assertEqual(public_view.display_name, "Alice Reader")
        self.assertFalse(hasattr(public_view, "email"))
        self.assertEqual([b.title for b in public_view.currently_reading], ["Dune"])
        self.assertEqual([b.title for b in public_view.recent_finished], ["The Hobbit"])
        self.assertEqual(public_view.recent_reviews[0].book_title, "The Hobbit")

        self.user_service.update_profile(
            self.db,
            alice,
            UserProfileUpdateRequest(is_public=False),
        )
        with self.assertRaises(UserNotFoundError):
            self.user_service.get_public_profile(self.db, bob, "alice")

        # Owner can still view their own profile when private
        self_view = self.user_service.get_public_profile(self.db, alice, "alice")
        self.assertEqual(self_view.username, "alice")
        self.assertFalse(self_view.is_public)

    def test_change_password_verifies_current_password_and_updates_hash(self):
        user = self.user_service.create_user(
            self.db,
            UserCreate(
                username="reader",
                email="reader@example.com",
                password="old-password-123",
            ),
        )

        with self.assertRaises(InvalidCredentialsError):
            self.user_service.change_password(
                self.db,
                user,
                UserPasswordChangeRequest(
                    current_password="wrong-password",
                    new_password="new-password-456",
                ),
            )

        self.user_service.change_password(
            self.db,
            user,
            UserPasswordChangeRequest(
                current_password="old-password-123",
                new_password="new-password-456",
            ),
        )
        token = self.auth_service.login(
            self.db,
            LoginRequest(email="reader@example.com", password="new-password-456"),
        )
        self.assertEqual(token.token_type, "bearer")


if __name__ == "__main__":
    unittest.main()

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.exceptions.users import EmailAlreadyExistsError, UsernameAlreadyExistsError
from app.models.user import User
from app.schemas.users import UserCreate
from app.utils.password import hash_password


class UserService:
    def create_user(self, db: Session, user_data: UserCreate) -> User:
        normalized_email = user_data.email.strip().lower()

        existing_username = db.scalar(
            select(User).where(User.username == user_data.username)
        )
        if existing_username is not None:
            raise UsernameAlreadyExistsError("Username already exists")

        existing_email = db.scalar(
            select(User).where(User.email == normalized_email)
        )
        if existing_email is not None:
            raise EmailAlreadyExistsError("Email already exists")

        user = User(
            username=user_data.username,
            email=normalized_email,
            hashed_password=hash_password(user_data.password),
        )
        db.add(user)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            if db.scalar(select(User).where(User.username == user_data.username)) is not None:
                raise UsernameAlreadyExistsError("Username already exists") from exc
            if db.scalar(select(User).where(User.email == normalized_email)) is not None:
                raise EmailAlreadyExistsError("Email already exists") from exc
            raise

        db.refresh(user)
        return user

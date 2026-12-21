from sqlalchemy import select
from sqlalchemy.orm import Session

from app.exceptions.users import EmailAlreadyExistsError, UsernameAlreadyExistsError
from app.models.user import User
from app.schemas.users import UserCreate
from app.utils.password import hash_password


class UserService:
    def create_user(self, db: Session, user_data: UserCreate) -> User:
        existing_username = db.scalar(
            select(User).where(User.username == user_data.username)
        )
        if existing_username is not None:
            raise UsernameAlreadyExistsError("Username already exists")

        existing_email = db.scalar(
            select(User).where(User.email == user_data.email)
        )
        if existing_email is not None:
            raise EmailAlreadyExistsError("Email already exists")

        user = User(
            username=user_data.username,
            email=user_data.email,
            hashed_password=hash_password(user_data.password),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.exceptions.auth import InvalidCredentialsError
from app.models.user import User
from app.schemas.auth import LoginRequest, TokenResponse
from app.utils.jwt import create_access_token
from app.utils.password import verify_password


class AuthService:
    def login(self, db: Session, login_data: LoginRequest) -> TokenResponse:
        normalized_email = login_data.email.strip().lower()
        user = db.scalar(select(User).where(User.email == normalized_email))
        if not user or not verify_password(login_data.password, user.hashed_password):
            raise InvalidCredentialsError()
        access_token = create_access_token(user.id)
        return TokenResponse(access_token=access_token, token_type="bearer")

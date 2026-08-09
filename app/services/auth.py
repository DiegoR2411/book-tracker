from sqlalchemy.orm import Session

from app.repositories.user import UserRepository
from app.schemas.auth import LoginRequest, TokenResponse
from app.exceptions.auth import InvalidCredentialsError
from app.utils.password import verify_password
from app.utils.jwt import create_access_token

class AuthService:
    def __init__(self, user_repository: UserRepository):
        self.user_repository = user_repository

    def login(self, db: Session, login_data: LoginRequest) -> TokenResponse:
        user = self.user_repository.get_by_email(db, login_data.email)
        if not user or not verify_password(login_data.password, user.hashed_password):
            raise InvalidCredentialsError()
        access_token = create_access_token(user.id)
        return TokenResponse(access_token=access_token, token_type="bearer")
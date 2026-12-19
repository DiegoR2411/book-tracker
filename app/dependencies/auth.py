from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from sqlalchemy.orm import Session

from app.database.session import get_db
from app.repositories.user import UserRepository
from app.services.auth import AuthService
from app.utils.jwt import decode_access_token

def get_auth_service()-> AuthService:
    user_repository = UserRepository()
    return AuthService(user_repository)

security = HTTPBearer()

def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)):
    payload = decode_access_token(credentials.credentials)
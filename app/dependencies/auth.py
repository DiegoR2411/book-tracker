from app.repositories.user import UserRepository
from app.services.auth import AuthService

def get_auth_service()-> AuthService:
    user_repository = UserRepository()
    return AuthService(user_repository)
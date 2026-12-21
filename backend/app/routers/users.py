from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limit
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.dependencies.users import get_user_service
from app.models.user import User
from app.schemas.users import (
    PublicUserProfileResponse,
    UserCreate,
    UserProfileResponse,
    UserProfileUpdateRequest,
    UserResponse,
)
from app.services.users import UserService

router = APIRouter(
    prefix="/users",
    tags=["users"],
)


@router.get("/me", response_model=UserProfileResponse)
def get_my_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_service: UserService = Depends(get_user_service),
) -> UserProfileResponse:
    return user_service.get_my_profile(db, current_user)


@router.patch("/me", response_model=UserProfileResponse)
def update_my_profile(
    updates: UserProfileUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_service: UserService = Depends(get_user_service),
) -> UserProfileResponse:
    return user_service.update_profile(db, current_user, updates)


@router.get("/{username}", response_model=PublicUserProfileResponse)
def get_user_profile(
    username: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_service: UserService = Depends(get_user_service),
) -> PublicUserProfileResponse:
    return user_service.get_public_profile(db, current_user, username)


@router.post(
    "",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("users_create", max_requests=5, window_seconds=60))],
)
def create_user(
    user_data: UserCreate,
    db: Session = Depends(get_db),
    user_service: UserService = Depends(get_user_service),
):
    return user_service.create_user(db, user_data)

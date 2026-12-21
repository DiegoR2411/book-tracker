from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.models.user import User
from app.schemas.shelves import (
    ShelfCreateRequest,
    ShelfResponse,
    ShelfUpdateRequest,
)
from app.services.shelves import ShelfService

router = APIRouter(prefix="/shelves", tags=["shelves"])


@router.get("", response_model=list[ShelfResponse])
def list_shelves(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ShelfResponse]:
    return ShelfService().list_shelves(db, current_user)


@router.post("", response_model=ShelfResponse, status_code=status.HTTP_201_CREATED)
def create_shelf(
    request: ShelfCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ShelfResponse:
    return ShelfService().create_shelf(db, current_user, request)


@router.patch("/{shelf_id}", response_model=ShelfResponse)
def update_shelf(
    shelf_id: int,
    request: ShelfUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ShelfResponse:
    return ShelfService().update_shelf(db, current_user, shelf_id, request)


@router.delete("/{shelf_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_shelf(
    shelf_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    ShelfService().delete_shelf(db, current_user, shelf_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

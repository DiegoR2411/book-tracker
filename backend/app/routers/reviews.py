from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.dependencies.reviews import get_review_service
from app.models.user import User
from app.schemas.reviews import ReviewCreateRequest, ReviewResponse, ReviewUpdateRequest
from app.services.reviews import ReviewService

router = APIRouter(
    prefix="/books/{book_id}/reviews",
    tags=["reviews"],
)


@router.get("", response_model=list[ReviewResponse])
def list_book_reviews(
    book_id: int,
    limit: Annotated[int | None, Query(ge=1, le=100)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    review_service: ReviewService = Depends(get_review_service),
) -> list[ReviewResponse]:
    return review_service.list_for_book(db, book_id, limit=limit, offset=offset)


@router.post(
    "",
    response_model=ReviewResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_book_review(
    book_id: int,
    request: ReviewCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    review_service: ReviewService = Depends(get_review_service),
) -> ReviewResponse:
    return review_service.create(db, current_user, book_id, request)


@router.put("/{review_id}", response_model=ReviewResponse)
def update_book_review(
    book_id: int,
    review_id: int,
    request: ReviewUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    review_service: ReviewService = Depends(get_review_service),
) -> ReviewResponse:
    return review_service.update(
        db,
        current_user,
        book_id,
        review_id,
        request,
    )


@router.delete("/{review_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_book_review(
    book_id: int,
    review_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    review_service: ReviewService = Depends(get_review_service),
) -> Response:
    review_service.delete(db, current_user, book_id, review_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

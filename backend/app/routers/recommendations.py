from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limit
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.dependencies.recommendations import get_recommendation_service
from app.models.user import User
from app.schemas.recommendations import RecommendationsResponse
from app.services.recommendations import RecommendationService

router = APIRouter(
    prefix="/recommendations",
    tags=["recommendations"],
)


@router.get(
    "",
    response_model=RecommendationsResponse,
    dependencies=[
        Depends(rate_limit("recommendations", max_requests=15, window_seconds=60))
    ],
)
def get_recommendations(
    limit: Annotated[int, Query(ge=1, le=20)] = 9,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    recommendation_service: RecommendationService = Depends(get_recommendation_service),
) -> RecommendationsResponse:
    return recommendation_service.get_recommendations(db, current_user, limit=limit)

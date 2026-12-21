from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.models.user import User
from app.schemas.community import CommunityOverviewResponse
from app.services.community import CommunityService

router = APIRouter(prefix="/community", tags=["community"])


@router.get("", response_model=CommunityOverviewResponse)
def get_community_overview(
    limit: Annotated[int, Query(ge=1, le=20)] = 6,
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_user),
) -> CommunityOverviewResponse:
    return CommunityService().get_overview(db, limit=limit)

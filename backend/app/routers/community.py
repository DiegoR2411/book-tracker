from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.models.user import User
from app.schemas.community import (
    CommunityBrowseResponse,
    CommunityBrowseSection,
    CommunityOverviewResponse,
)
from app.services.community import CommunityService

router = APIRouter(prefix="/community", tags=["community"])


@router.get("", response_model=CommunityOverviewResponse)
def get_community_overview(
    limit: Annotated[int, Query(ge=1, le=20)] = 6,
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_user),
) -> CommunityOverviewResponse:
    return CommunityService().get_overview(db, limit=limit)


@router.get("/browse", response_model=CommunityBrowseResponse)
def browse_community(
    section: CommunityBrowseSection,
    q: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 18,
    offset: Annotated[int, Query(ge=0)] = 0,
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_user),
) -> CommunityBrowseResponse:
    return CommunityService().browse(
        db,
        section=section,
        query=q,
        limit=limit,
        offset=offset,
    )

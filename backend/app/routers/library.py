from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limit
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.dependencies.library import get_library_service
from app.enums.reading_status import ReadingStatus
from app.integrations.book_enrichment import get_enriched_open_library_book
from app.models.user import User
from app.schemas.imports import CsvImportRequest, CsvImportSummaryResponse
from app.schemas.library import (
    AddLibraryBookRequest,
    LibraryBookDetailResponse,
    LibraryEntryResponse,
    LibraryPageResponse,
    LibrarySortOption,
    UpdateReadingDatesRequest,
    UpdateReadingProgressRequest,
    UpdateReadingStatusRequest,
)
from app.schemas.shelves import (
    ReadingNoteCreateRequest,
    ReadingNoteResponse,
    ReadingNoteUpdateRequest,
    UpdateEntryShelvesRequest,
)
from app.services.imports import LibraryImportService
from app.services.library import LibraryService
from app.services.shelves import ReadingNoteService, ShelfService

router = APIRouter(prefix="/library", tags=["library"])


@router.post(
    "/import",
    response_model=CsvImportSummaryResponse,
    dependencies=[Depends(rate_limit("library_import", max_requests=5, window_seconds=60))],
)
def import_library_csv(
    request: CsvImportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CsvImportSummaryResponse:
    return LibraryImportService().import_csv(db, current_user, request)


@router.get("/page", response_model=LibraryPageResponse)
def list_library_page(
    reading_status: Annotated[ReadingStatus | None, Query(alias="status")] = None,
    re_read: bool | None = None,
    shelf_id: Annotated[int | None, Query(ge=1)] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    sort: LibrarySortOption = "recent",
    limit: Annotated[int, Query(ge=1, le=100)] = 12,
    offset: Annotated[int, Query(ge=0)] = 0,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> LibraryPageResponse:
    return library_service.list_entries_page(
        db,
        current_user,
        status=reading_status,
        re_read=re_read,
        shelf_id=shelf_id,
        query=q,
        sort=sort,
        limit=limit,
        offset=offset,
    )


@router.get("/{entry_id}", response_model=LibraryBookDetailResponse)
def get_library_book_detail(
    entry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> LibraryBookDetailResponse:
    return library_service.get_entry_detail(db, current_user, entry_id)


@router.get("", response_model=list[LibraryEntryResponse])
def list_library(
    reading_status: Annotated[ReadingStatus | None, Query(alias="status")] = None,
    re_read: bool | None = None,
    shelf_id: Annotated[int | None, Query(ge=1)] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    sort: LibrarySortOption = "recent",
    limit: Annotated[int | None, Query(ge=1, le=100)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> list[LibraryEntryResponse]:
    return library_service.list_entries(
        db,
        current_user,
        status=reading_status,
        re_read=re_read,
        shelf_id=shelf_id,
        query=q,
        sort=sort,
        limit=limit,
        offset=offset,
    )


@router.post(
    "",
    response_model=LibraryEntryResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_book_to_library(
    request: AddLibraryBookRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> LibraryEntryResponse:
    return library_service.add_open_library_book(
        db,
        current_user,
        request.open_library_id,
        lambda open_library_id: get_enriched_open_library_book(open_library_id)[0],
        status=request.status,
        total_pages=request.total_pages,
    )


@router.patch("/{entry_id}", response_model=LibraryEntryResponse)
def update_library_status(
    entry_id: int,
    request: UpdateReadingStatusRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> LibraryEntryResponse:
    return library_service.update_status(db, current_user, entry_id, request)


@router.patch("/{entry_id}/progress", response_model=LibraryEntryResponse)
def update_library_progress(
    entry_id: int,
    request: UpdateReadingProgressRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> LibraryEntryResponse:
    return library_service.update_progress(
        db,
        current_user,
        entry_id,
        request.current_page,
        total_pages=request.total_pages,
    )


@router.patch("/{entry_id}/dates", response_model=LibraryEntryResponse)
def update_library_dates(
    entry_id: int,
    request: UpdateReadingDatesRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> LibraryEntryResponse:
    return library_service.update_dates(db, current_user, entry_id, request)


@router.post("/{entry_id}/reread", response_model=LibraryEntryResponse)
def start_library_reread(
    entry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> LibraryEntryResponse:
    return library_service.start_reread(db, current_user, entry_id)


@router.post(
    "/{entry_id}/enrich",
    response_model=LibraryBookDetailResponse,
    dependencies=[Depends(rate_limit("library_enrich", max_requests=15, window_seconds=60))],
)
def enrich_library_book(
    entry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> LibraryBookDetailResponse:
    return library_service.enrich_entry(db, current_user, entry_id)


@router.put("/{entry_id}/shelves", response_model=LibraryEntryResponse)
def set_library_entry_shelves(
    entry_id: int,
    request: UpdateEntryShelvesRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> LibraryEntryResponse:
    ShelfService().replace_entry_shelves(db, current_user, entry_id, request.shelf_ids)
    db.expire_all()
    return library_service._get_entry_response(db, current_user.id, entry_id)


@router.get("/{entry_id}/notes", response_model=list[ReadingNoteResponse])
def list_library_entry_notes(
    entry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ReadingNoteResponse]:
    return ReadingNoteService().list_notes(db, current_user, entry_id)


@router.post(
    "/{entry_id}/notes",
    response_model=ReadingNoteResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_library_entry_note(
    entry_id: int,
    request: ReadingNoteCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ReadingNoteResponse:
    return ReadingNoteService().create_note(db, current_user, entry_id, request)


@router.patch("/{entry_id}/notes/{note_id}", response_model=ReadingNoteResponse)
def update_library_entry_note(
    entry_id: int,
    note_id: int,
    request: ReadingNoteUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ReadingNoteResponse:
    return ReadingNoteService().update_note(db, current_user, entry_id, note_id, request)


@router.delete(
    "/{entry_id}/notes/{note_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_library_entry_note(
    entry_id: int,
    note_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    ReadingNoteService().delete_note(db, current_user, entry_id, note_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_book_from_library(
    entry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> Response:
    library_service.remove_entry(db, current_user, entry_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

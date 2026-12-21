from datetime import date, datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.enums.reading_status import ReadingStatus
from app.schemas.books import BookResponse, OpenLibraryId
from app.schemas.reviews import ReviewResponse
from app.schemas.shelves import ReadingNoteResponse, ShelfTagResponse

LibrarySortOption = Literal["recent", "title", "author", "progress", "rating", "year"]


class AddLibraryBookRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    open_library_id: OpenLibraryId
    status: ReadingStatus = ReadingStatus.WANT_TO_READ
    total_pages: int | None = Field(default=None, ge=1, le=100_000)


class LibraryEntryResponse(BaseModel):
    id: int
    status: ReadingStatus
    current_page: int
    re_read_count: int
    added_at: datetime
    start_date: date | None
    finish_date: date | None
    user_rating: int | None = None
    shelves: list[ShelfTagResponse] = Field(default_factory=list)
    book: BookResponse


class LibraryBookDetailResponse(LibraryEntryResponse):
    reviews: list[ReviewResponse]
    notes: list[ReadingNoteResponse] = Field(default_factory=list)


class LibraryCountsResponse(BaseModel):
    total: int
    want_to_read: int
    reading: int
    finished: int
    on_hold: int
    dropped: int
    rereads: int
    total_pages_read: int
    finished_this_year: int


class LibraryPageResponse(BaseModel):
    items: list[LibraryEntryResponse]
    total: int
    limit: int
    offset: int
    counts: LibraryCountsResponse
    owned_open_library_ids: dict[str, int] = Field(default_factory=dict)


class UpdateReadingStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: ReadingStatus


class UpdateReadingProgressRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_page: int = Field(ge=0, le=100_000)
    total_pages: int | None = Field(default=None, ge=1, le=100_000)


class UpdateReadingDatesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_date: date | None
    finish_date: date | None

    @model_validator(mode="after")
    def validate_date_range(self):
        today = datetime.now(timezone.utc).date()
        if self.start_date is not None and self.start_date > today:
            raise ValueError("start_date cannot be in the future")
        if self.finish_date is not None and self.finish_date > today:
            raise ValueError("finish_date cannot be in the future")
        if (
            self.start_date is not None
            and self.finish_date is not None
            and self.finish_date < self.start_date
        ):
            raise ValueError("finish_date cannot be before start_date")
        return self

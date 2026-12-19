from datetime import date, datetime, timezone
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.enums.reading_status import ReadingStatus


BookTitle = Annotated[str, StringConstraints(min_length=1, max_length=255)]
BookAuthorName = Annotated[str, StringConstraints(min_length=1, max_length=255)]
OpenLibraryId = Annotated[
    str,
    StringConstraints(pattern=r"^OL[0-9]+W$", max_length=20),
]


class OpenLibraryBook(BaseModel):
    model_config = ConfigDict(extra="forbid")

    open_library_id: OpenLibraryId
    title: BookTitle
    author_names: list[BookAuthorName] = Field(default_factory=list, max_length=20)
    publication_year: int | None = None
    cover_url: Annotated[str, StringConstraints(max_length=500)] | None = None
    isbn: Annotated[str, StringConstraints(max_length=20)] | None = None
    language: Annotated[str, StringConstraints(max_length=10)] | None = None
    total_pages: int | None = Field(default=None, ge=1, le=1_000_000)


class AddLibraryBookRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    open_library_id: OpenLibraryId


class BookResponse(BaseModel):
    id: int
    open_library_id: OpenLibraryId | None
    title: str
    author_names: list[str]
    publication_year: int | None
    cover_url: str | None
    isbn: str | None
    language: str | None
    total_pages: int | None


class LibraryEntryResponse(BaseModel):
    id: int
    status: ReadingStatus
    rating: int | None
    current_page: int
    re_read_count: int
    added_at: datetime
    start_date: date | None
    finish_date: date | None
    book: BookResponse


class ReviewCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rating: int | None = Field(default=None, ge=1, le=5)
    content: Annotated[str, StringConstraints(max_length=5000)] | None = None
    contains_spoilers: bool = False

    @field_validator("content")
    @classmethod
    def normalize_content(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    @model_validator(mode="after")
    def require_rating_or_comment(self):
        if self.rating is None and self.content is None:
            raise ValueError("A rating or a non-empty comment is required")
        return self


class ReviewUpdateRequest(ReviewCreateRequest):
    pass


class ReviewResponse(BaseModel):
    id: int
    user_id: int
    username: str
    book_id: int
    rating: int | None
    content: str | None
    contains_spoilers: bool
    created_at: datetime
    updated_at: datetime


class LibraryBookDetailResponse(LibraryEntryResponse):
    reviews: list[ReviewResponse]


class UpdateReadingStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: ReadingStatus


class UpdateReadingProgressRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_page: int = Field(ge=0, le=1_000_000)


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

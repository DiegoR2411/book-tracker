from datetime import date, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator

from app.enums.reading_status import ReadingStatus

UsernameStr = Annotated[
    str,
    StringConstraints(
        min_length=3,
        max_length=50,
        strip_whitespace=True,
        pattern=r"^[A-Za-z0-9._-]+$",
    ),
]


class UserCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: UsernameStr
    email: EmailStr
    password: Annotated[
        str,
        StringConstraints(
            min_length=8,
            max_length=128,
        ),
    ]

    @field_validator("email", mode="after")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: EmailStr
    display_name: str | None = None
    bio: str | None = None
    favorite_genre: str | None = None
    annual_reading_goal: int | None = None
    is_public: bool = True
    created_at: datetime


class ReadingStatsResponse(BaseModel):
    total_books: int = 0
    want_to_read: int = 0
    reading: int = 0
    finished: int = 0
    on_hold: int = 0
    dropped: int = 0
    rereading: int = 0
    total_rereads: int = 0
    finished_this_year: int = 0
    total_pages_read: int = 0
    total_reviews: int = 0
    average_rating: float | None = None


class UserProfileResponse(UserResponse):
    stats: ReadingStatsResponse


class UserProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: UsernameStr | None = None
    display_name: Annotated[str, StringConstraints(max_length=80)] | None = None
    bio: Annotated[str, StringConstraints(max_length=500)] | None = None
    favorite_genre: Annotated[str, StringConstraints(max_length=60)] | None = None
    annual_reading_goal: int | None = Field(default=None, ge=1, le=1000)
    is_public: bool | None = None

    @field_validator("display_name", "bio", "favorite_genre")
    @classmethod
    def normalize_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class UserPasswordChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: Annotated[
        str,
        StringConstraints(
            min_length=8,
            max_length=128,
        ),
    ]


class ProfileBookSummary(BaseModel):
    book_id: int
    open_library_id: str | None = None
    title: str
    author_names: list[str]
    cover_url: str | None = None
    status: ReadingStatus
    current_page: int
    total_pages: int | None = None
    finish_date: date | None = None


class ProfileReviewSummary(BaseModel):
    id: int
    book_id: int
    book_title: str
    book_cover_url: str | None = None
    rating: int | None = None
    content: str | None = None
    contains_spoilers: bool = False
    created_at: datetime


class PublicUserProfileResponse(BaseModel):
    id: int
    username: str
    display_name: str | None = None
    bio: str | None = None
    favorite_genre: str | None = None
    annual_reading_goal: int | None = None
    is_public: bool = True
    created_at: datetime
    stats: ReadingStatsResponse
    currently_reading: list[ProfileBookSummary] = Field(default_factory=list)
    recent_finished: list[ProfileBookSummary] = Field(default_factory=list)
    recent_reviews: list[ProfileReviewSummary] = Field(default_factory=list)

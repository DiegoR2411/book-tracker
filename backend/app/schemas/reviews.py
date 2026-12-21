from datetime import datetime
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)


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

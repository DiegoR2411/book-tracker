from datetime import datetime
import re
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator

HEX_COLOR_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")


def _clean_shelf_name(value: str) -> str:
    cleaned = " ".join(value.strip().split())
    if not cleaned:
        raise ValueError("Shelf name cannot be blank")
    if len(cleaned) > 50:
        raise ValueError("Shelf name must be 50 characters or fewer")
    return cleaned


def _clean_color(value: str) -> str:
    cleaned = value.strip().lower()
    if not HEX_COLOR_PATTERN.match(cleaned):
        raise ValueError("Color must be a 6-digit hex code like #2c528c")
    return cleaned


class ShelfTagResponse(BaseModel):
    id: int
    name: str
    color: str


class ShelfResponse(ShelfTagResponse):
    book_count: int
    created_at: datetime


class ShelfCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=50)
    color: str = Field(default="#2c528c", max_length=20)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _clean_shelf_name(value)

    @field_validator("color")
    @classmethod
    def validate_color(cls, value: str) -> str:
        return _clean_color(value)


class ShelfUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=50)
    color: str | None = Field(default=None, max_length=20)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _clean_shelf_name(value)

    @field_validator("color")
    @classmethod
    def validate_color(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _clean_color(value)


class UpdateEntryShelvesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shelf_ids: list[Annotated[int, Field(ge=1)]] = Field(default_factory=list, max_length=50)


class ReadingNoteResponse(BaseModel):
    id: int
    library_id: int
    content: str
    page_number: int | None
    is_quote: bool
    created_at: datetime
    updated_at: datetime


class ReadingNoteCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=4000)
    page_number: int | None = Field(default=None, ge=0, le=100_000)
    is_quote: bool = False

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Note content cannot be blank")
        return cleaned


class ReadingNoteUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str | None = Field(default=None, min_length=1, max_length=4000)
    page_number: int | None = Field(default=None, ge=0, le=100_000)
    is_quote: bool | None = None

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Note content cannot be blank")
        return cleaned

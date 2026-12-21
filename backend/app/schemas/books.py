from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.schemas.reviews import ReviewResponse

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
    description: Annotated[str, StringConstraints(max_length=5000)] | None = None
    publication_year: int | None = None
    cover_url: Annotated[str, StringConstraints(max_length=500)] | None = None
    isbn: Annotated[str, StringConstraints(max_length=20)] | None = None
    language: Annotated[str, StringConstraints(max_length=10)] | None = None
    total_pages: int | None = Field(default=None, ge=1, le=1_000_000)


class BookSearchResponse(BaseModel):
    results: list[OpenLibraryBook]


class BookResponse(BaseModel):
    id: int
    open_library_id: OpenLibraryId | None
    title: str
    author_names: list[str]
    description: str | None = None
    publication_year: int | None
    cover_url: str | None
    isbn: str | None
    language: str | None
    total_pages: int | None
    average_rating: float | None = None
    review_count: int = 0


class BookPreviewResponse(BaseModel):
    open_library_id: OpenLibraryId
    title: str
    author_names: list[str]
    description: str | None = None
    subjects: list[str] = Field(default_factory=list)
    publication_year: int | None = None
    cover_url: str | None = None
    isbn: str | None = None
    language: str | None = None
    total_pages: int | None = None
    catalog_book_id: int | None = None
    in_library: bool = False
    library_entry_id: int | None = None
    average_rating: float | None = None
    review_count: int = 0
    reviews: list[ReviewResponse] = Field(default_factory=list)

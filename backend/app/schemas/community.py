from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class CommunityStatsResponse(BaseModel):
    total_readers: int
    total_books: int
    total_reviews: int
    currently_reading_now: int


class CommunityBookItem(BaseModel):
    book_id: int
    open_library_id: str | None
    title: str
    author_names: list[str]
    cover_url: str | None
    publication_year: int | None
    total_pages: int | None
    average_rating: float | None
    review_count: int
    readers_count: int


class CommunityReviewItem(BaseModel):
    id: int
    rating: int | None
    content: str | None
    contains_spoilers: bool
    created_at: datetime
    username: str
    display_name: str | None
    book_id: int
    open_library_id: str | None
    book_title: str
    book_authors: list[str]
    book_cover_url: str | None
    book_publication_year: int | None
    book_total_pages: int | None


class CommunityReaderItem(BaseModel):
    username: str
    display_name: str | None
    bio: str | None
    favorite_genre: str | None
    books_count: int
    finished_count: int
    reviews_count: int
    currently_reading_title: str | None


class CommunityReadingItem(BaseModel):
    entry_id: int
    username: str
    display_name: str | None
    current_page: int
    total_pages: int | None
    re_read_count: int
    book_id: int
    open_library_id: str | None
    book_title: str
    book_authors: list[str]
    book_cover_url: str | None
    book_publication_year: int | None


CommunityBrowseSection = Literal["readers", "books", "reviews", "reading"]


class CommunityBrowseResponse(BaseModel):
    section: CommunityBrowseSection
    total: int
    books: list[CommunityBookItem] = Field(default_factory=list)
    readers: list[CommunityReaderItem] = Field(default_factory=list)
    reviews: list[CommunityReviewItem] = Field(default_factory=list)
    reading_now: list[CommunityReadingItem] = Field(default_factory=list)


class CommunityOverviewResponse(BaseModel):
    stats: CommunityStatsResponse
    top_rated_books: list[CommunityBookItem]
    popular_books: list[CommunityBookItem]
    recent_reviews: list[CommunityReviewItem]
    readers: list[CommunityReaderItem]

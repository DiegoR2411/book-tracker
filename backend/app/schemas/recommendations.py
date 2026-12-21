from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.books import OpenLibraryBook

RecommendationSource = Literal[
    "rated_author",
    "favorite_genre",
    "library_author",
    "popular",
]


class RecommendationItem(BaseModel):
    book: OpenLibraryBook
    reason: str
    source: RecommendationSource


class RecommendationsResponse(BaseModel):
    based_on: list[str] = Field(default_factory=list)
    recommendations: list[RecommendationItem] = Field(default_factory=list)

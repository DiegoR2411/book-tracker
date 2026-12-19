from pydantic import BaseModel

from app.schemas.books import OpenLibraryBook


class BookSearchResponse(BaseModel):
    results: list[OpenLibraryBook]

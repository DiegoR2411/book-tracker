from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.rate_limit import rate_limit
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.dependencies.library import get_library_service
from app.integrations.book_enrichment import get_enriched_open_library_book
from app.integrations.google_books import fetch_google_book_metadata
from app.integrations.open_library import (
    find_sibling_work_pages,
    get_work_details,
    search_books,
)
from app.integrations.wikipedia import fetch_wikipedia_book_metadata
from app.models.book import Book
from app.models.book_author import BookAuthor
from app.models.library import Library
from app.models.review import Review
from app.models.user import User
from app.schemas.books import BookPreviewResponse, BookSearchResponse
from app.schemas.reviews import ReviewResponse
from app.services.library import LibraryService

router = APIRouter(prefix="/books", tags=["books"])


@router.get(
    "/search",
    response_model=BookSearchResponse,
    dependencies=[Depends(rate_limit("books_search", max_requests=30, window_seconds=60))],
)
def search_catalog(
    q: Annotated[str | None, Query(max_length=100)] = None,
    genre: Annotated[str | None, Query(max_length=60)] = None,
    limit: Annotated[int, Query(ge=1, le=20)] = 10,
    _current_user: User = Depends(get_current_user),
) -> BookSearchResponse:
    query = q.strip() if q else ""
    cleaned_genre = genre.strip() if genre else ""
    if len(query) < 2 and len(cleaned_genre) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide a search query or a genre of at least 2 characters",
        )

    return BookSearchResponse(
        results=search_books(
            query or None,
            limit,
            subject=cleaned_genre or None,
        )
    )


@router.get(
    "/{open_library_id}",
    response_model=BookPreviewResponse,
    dependencies=[
        Depends(rate_limit("books_preview", max_requests=30, window_seconds=60))
    ],
)
def get_catalog_book_preview(
    open_library_id: Annotated[str, Path(pattern=r"^OL[0-9]+W$", max_length=20)],
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    library_service: LibraryService = Depends(get_library_service),
) -> BookPreviewResponse:
    api_id = f"openlibrary:{open_library_id}"
    local_book = db.scalar(
        select(Book)
        .options(
            selectinload(Book.book_authors).joinedload(BookAuthor.author),
            selectinload(Book.reviews).joinedload(Review.user),
        )
        .where(Book.api_id == api_id)
    )

    if local_book is not None:
        subjects = library_service.enrich_catalog_book(
            db,
            local_book,
            fetch_work_details=get_work_details,
            fetch_fallback=fetch_google_book_metadata,
            fetch_wikipedia=fetch_wikipedia_book_metadata,
            fetch_sibling_pages=find_sibling_work_pages,
        )
        local_book = db.scalar(
            select(Book)
            .options(
                selectinload(Book.book_authors).joinedload(BookAuthor.author),
                selectinload(Book.reviews).joinedload(Review.user),
            )
            .where(Book.id == local_book.id)
        )
        assert local_book is not None

        entry = db.scalar(
            select(Library).where(
                Library.user_id == current_user.id,
                Library.book_id == local_book.id,
            )
        )
        reviews = [
            ReviewResponse(
                id=review.id,
                user_id=review.user_id,
                username=review.user.username,
                book_id=review.book_id,
                rating=review.rating,
                content=review.content,
                contains_spoilers=review.contains_spoilers,
                created_at=review.created_at,
                updated_at=review.updated_at,
            )
            for review in sorted(
                local_book.reviews,
                key=lambda review: (review.created_at, review.id),
                reverse=True,
            )
        ]
        ratings = [review.rating for review in local_book.reviews if review.rating is not None]
        average_rating = round(sum(ratings) / len(ratings), 1) if ratings else None

        return BookPreviewResponse(
            open_library_id=open_library_id,
            title=local_book.title,
            author_names=[
                book_author.author.name for book_author in local_book.book_authors
            ],
            description=local_book.description,
            subjects=subjects,
            publication_year=local_book.publication_year,
            cover_url=local_book.cover_url,
            isbn=local_book.isbn,
            language=local_book.language,
            total_pages=local_book.total_pages,
            catalog_book_id=local_book.id,
            in_library=entry is not None,
            library_entry_id=entry.id if entry is not None else None,
            average_rating=average_rating,
            review_count=len(reviews),
            reviews=reviews,
        )

    remote_book, subjects = get_enriched_open_library_book(open_library_id)
    return BookPreviewResponse(
        open_library_id=remote_book.open_library_id,
        title=remote_book.title,
        author_names=remote_book.author_names,
        description=remote_book.description,
        subjects=subjects,
        publication_year=remote_book.publication_year,
        cover_url=remote_book.cover_url,
        isbn=remote_book.isbn,
        language=remote_book.language,
        total_pages=remote_book.total_pages,
    )

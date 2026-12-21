from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

from app.exceptions.auth import (
    InvalidCredentialsError,
    InvalidRefreshTokenError,
    InvalidResetTokenError,
)
from app.exceptions.books import (
    BookAlreadyInLibraryError,
    BookCatalogTimeoutError,
    BookCatalogUnavailableError,
    BookNotFinishedForRereadError,
    CatalogBookNotFoundError,
    LibraryEntryNotFoundError,
    ReadingDatesInconsistentError,
    ReadingProgressOutOfRangeError,
    TotalPagesRequiredError,
)
from app.exceptions.reviews import ReviewAlreadyExistsError, ReviewNotFoundError
from app.exceptions.shelves import (
    ReadingNoteNotFoundError,
    ShelfAlreadyExistsError,
    ShelfNotFoundError,
)
from app.exceptions.users import (
    EmailAlreadyExistsError,
    UsernameAlreadyExistsError,
    UserNotFoundError,
)


def register_exception_handlers(app: FastAPI):

    @app.exception_handler(UsernameAlreadyExistsError)
    async def username_exists_handler(
        request: Request,
        exc: UsernameAlreadyExistsError,
    ):
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": "Username already exists"},
        )

    @app.exception_handler(EmailAlreadyExistsError)
    async def email_exists_handler(
        request: Request,
        exc: EmailAlreadyExistsError,
    ):
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": "Email already exists"},
        )

    @app.exception_handler(UserNotFoundError)
    async def user_not_found_handler(
        request: Request,
        exc: UserNotFoundError,
    ):
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "User profile not found"},
        )

    @app.exception_handler(InvalidCredentialsError)
    async def invalid_credentials_handler(
        request: Request,
        exc: InvalidCredentialsError,
    ):
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": "Invalid email or password"},
        )

    @app.exception_handler(InvalidRefreshTokenError)
    async def invalid_refresh_token_handler(
        request: Request,
        exc: InvalidRefreshTokenError,
    ):
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": "Invalid or expired refresh token"},
        )

    @app.exception_handler(InvalidResetTokenError)
    async def invalid_reset_token_handler(
        request: Request,
        exc: InvalidResetTokenError,
    ):
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"detail": "Invalid or expired password reset token"},
        )

    @app.exception_handler(BookCatalogTimeoutError)
    async def book_catalog_timeout_handler(
        request: Request,
        exc: BookCatalogTimeoutError,
    ):
        return JSONResponse(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            content={"detail": "The Open Library search timed out"},
        )

    @app.exception_handler(BookCatalogUnavailableError)
    async def book_catalog_unavailable_handler(
        request: Request,
        exc: BookCatalogUnavailableError,
    ):
        return JSONResponse(
            status_code=status.HTTP_502_BAD_GATEWAY,
            content={"detail": "The Open Library catalog is unavailable"},
        )

    @app.exception_handler(BookAlreadyInLibraryError)
    async def book_already_in_library_handler(
        request: Request,
        exc: BookAlreadyInLibraryError,
    ):
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": "This book is already in your library"},
        )

    @app.exception_handler(LibraryEntryNotFoundError)
    async def library_entry_not_found_handler(
        request: Request,
        exc: LibraryEntryNotFoundError,
    ):
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "Library entry not found"},
        )

    @app.exception_handler(CatalogBookNotFoundError)
    async def catalog_book_not_found_handler(
        request: Request,
        exc: CatalogBookNotFoundError,
    ):
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "Book not found"},
        )

    @app.exception_handler(ReadingProgressOutOfRangeError)
    async def reading_progress_out_of_range_handler(
        request: Request,
        exc: ReadingProgressOutOfRangeError,
    ):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": "Current page cannot exceed the book's total pages"},
        )

    @app.exception_handler(TotalPagesRequiredError)
    async def total_pages_required_handler(
        request: Request,
        exc: TotalPagesRequiredError,
    ):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "detail": "Set the book's total pages before updating reading progress"
            },
        )

    @app.exception_handler(ReadingDatesInconsistentError)
    async def reading_dates_inconsistent_handler(
        request: Request,
        exc: ReadingDatesInconsistentError,
    ):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": "Reading dates are not consistent with the book status"},
        )

    @app.exception_handler(BookNotFinishedForRereadError)
    async def book_not_finished_for_reread_handler(
        request: Request,
        exc: BookNotFinishedForRereadError,
    ):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": "Only finished books can start a re-read"},
        )

    @app.exception_handler(ReviewAlreadyExistsError)
    async def review_already_exists_handler(
        request: Request,
        exc: ReviewAlreadyExistsError,
    ):
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": "You already reviewed this book"},
        )

    @app.exception_handler(ReviewNotFoundError)
    async def review_not_found_handler(
        request: Request,
        exc: ReviewNotFoundError,
    ):
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "Review not found"},
        )

    @app.exception_handler(ShelfAlreadyExistsError)
    async def shelf_already_exists_handler(
        request: Request,
        exc: ShelfAlreadyExistsError,
    ):
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": "A shelf with this name already exists"},
        )

    @app.exception_handler(ShelfNotFoundError)
    async def shelf_not_found_handler(
        request: Request,
        exc: ShelfNotFoundError,
    ):
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "Shelf not found"},
        )

    @app.exception_handler(ReadingNoteNotFoundError)
    async def reading_note_not_found_handler(
        request: Request,
        exc: ReadingNoteNotFoundError,
    ):
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "Reading note not found"},
        )
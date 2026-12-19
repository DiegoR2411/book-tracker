from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

from app.exceptions.auth import InvalidCredentialsError
from app.exceptions.books import (
    BookAlreadyInLibraryError,
    BookCatalogTimeoutError,
    BookCatalogUnavailableError,
    LibraryEntryNotFoundError,
    ReadingProgressOutOfRangeError,
)
from app.exceptions.user import (
    UsernameAlreadyExistsError,
    EmailAlreadyExistsError,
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

    @app.exception_handler(InvalidCredentialsError)
    async def invalid_credentials_handler(
        request: Request,
        exc: InvalidCredentialsError,
    ):
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": "Invalid email or password"},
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

    @app.exception_handler(ReadingProgressOutOfRangeError)
    async def reading_progress_out_of_range_handler(
        request: Request,
        exc: ReadingProgressOutOfRangeError,
    ):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": "Current page cannot exceed the book's total pages"},
        )
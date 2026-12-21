from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

import app.models

from app.core.config import settings
from app.database.session import get_db
from app.exceptions.handlers import register_exception_handlers
from app.routers import (
    auth,
    books,
    community,
    library,
    recommendations,
    reviews,
    shelves,
    users,
)

app = FastAPI(
    title="Book Tracker API",
    docs_url="/docs" if settings.enable_docs else None,
    redoc_url="/redoc" if settings.enable_docs else None,
    openapi_url="/openapi.json" if settings.enable_docs else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault(
        "Referrer-Policy",
        "strict-origin-when-cross-origin",
    )
    return response

register_exception_handlers(app)

app.include_router(auth.router)
app.include_router(books.router)
app.include_router(community.router)
app.include_router(library.router)
app.include_router(recommendations.router)
app.include_router(reviews.router)
app.include_router(shelves.router)
app.include_router(users.router)


@app.get("/")
def root():
    return {"message": "Welcome to Book Tracker API"}


@app.get("/health", tags=["health"])
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable",
        ) from exc
    return {"status": "ok"}

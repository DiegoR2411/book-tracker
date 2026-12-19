from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import app.models

from app.routers import auth, books, library, reviews, user
from app.exceptions.handlers import register_exception_handlers
from app.core.config import settings

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

register_exception_handlers(app)

app.include_router(auth.router)
app.include_router(books.router)
app.include_router(library.router)
app.include_router(reviews.router)
app.include_router(user.router)

@app.get("/")
def root():
    return {"message": "Welcome to Book Tracker API"}
# Book Tracker

Book Tracker is a backend-focused application that allows users to organize their books, track their reading progress, and manage their reading experience.

## About

Book Tracker is a platform designed for readers to organize their personal library, track their reading progress, review books, and discover new titles.

The application allows users to manage their books and build a personalized reading experience.

## Features

### Implemented

- User creation
- Username and email validation
- Password hashing
- User data persistence with PostgreSQL
- Login with JWT and authenticated-user resolution
- Authenticated user profile (`GET /users/me`)
- Book search through the free Open Library Search API
- Personal library with per-user reading status
- Reading progress and start/completion dates

### Planned

- Book reviews and ratings
- User profiles
- Recommendations

## Technologies

- Python
- FastAPI
- PostgreSQL
- SQLAlchemy
- Pydantic
- Uvicorn
- Alembic
- Git
- GitHub

## Roadmap

- [x] User creation
- [x] Password hashing
- [x] Username and email validation
- [x] JWT authentication
- [x] Authenticated user profile
- [x] Open Library book search
- [x] Personal library
- [x] Reading status tracking
- [x] Reading progress and completion dates
- [ ] Reviews and ratings
- [ ] User profiles
- [ ] Recommendations

## Project Status

Under development.

Current progress:

- Backend architecture established
- Database integration completed
- User module implemented
- User validation implemented
- JWT login and authenticated-user dependency implemented
- Authenticated user profile endpoint implemented
- Open Library search and authenticated personal library endpoints implemented
- Reading progress and start/completion timestamps implemented
- Initial API endpoints available

## Project structure

```text
backend/   FastAPI application, dependencies, and Alembic migrations
frontend/  Placeholder for the future frontend application
compose.yaml
.env       Local configuration (not committed)
```

## Run locally with Docker

Docker Compose starts PostgreSQL and the API together. The API waits for the
database to become healthy, applies pending migrations, and then starts FastAPI.

The root `.env` file is already present in this checkout and is ignored by Git.
Keep your existing values; do not commit this file. For a fresh clone, create it
once with `cp .env.example .env` and replace the example database password and
secret key before starting the services.

From the repository root, run:

```bash
docker compose up --build
```

The API is available at `http://localhost:8000`. FastAPI provides interactive
API documentation (Swagger UI) at `http://localhost:8000/docs`.
PostgreSQL is available to host tools at `localhost:5433` (override
`DB_PUBLISH_PORT` in `.env` if that port is also in use); containers connect to
it internally on port `5432`.

To run in the background, use `docker compose up --build -d`; view API logs with
`docker compose logs -f api`. Stop the services with `docker compose down`.
PostgreSQL data persists in a Docker volume when the services are stopped.

To try the profile endpoint, create a user with `POST /users/`, sign in with
`POST /auth/login`, then call `GET /users/me` with the returned access token as a
Bearer token. In `/docs`, click **Authorize** and enter the token to try the
protected endpoints.

## Book search and personal library

Book search uses the free Open Library Search API and does not require an API key.
After signing in, search with `GET /books/search?q=the+hobbit` using the JWT
Bearer token. Choose a result, then send its fields to `POST /library` with the
same token and an optional reading `status`:

```json
{
  "open_library_id": "OL27482W",
  "title": "Book title",
  "author_names": ["J. R. R. Tolkien"],
  "publication_year": 1937,
  "cover_url": "https://covers.openlibrary.org/b/id/123-M.jpg",
  "isbn": "9780000000000",
  "language": "eng",
  "total_pages": 310,
  "status": "Want to Read"
}
```

Use the exact book data returned by search. Authenticated library endpoints:

- `GET /library` lists the signed-in user's books.
- `PATCH /library/{entry_id}` updates a reading status, for example
  `{"status": "Reading"}`.
- `PATCH /library/{entry_id}/progress` updates the current page, for example
  `{"current_page": 42}`. Page numbers cannot be negative or exceed the known
  total page count. Progress updates start the reading date; changing the status
  to `Read` records the completion date and sets the page to the known total.
- Changing a completed book to `Re-reading` starts a new reading cycle, clears
  its completion date, resets its page count, and increments the reread count.
- `DELETE /library/{entry_id}` removes a book from that user's library without
  deleting the shared catalog record.

Run the backend unit tests from the project root with
`sudo docker compose exec api python -m unittest discover -s tests -v`. Rebuild
the API image after changing backend dependencies; application code is mounted
into the container for development.

Changing the application connection does not copy data from an existing MySQL
database. Existing records must be migrated separately before switching over.

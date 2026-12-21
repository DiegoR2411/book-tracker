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
- Authenticated user profile and reading statistics (`GET /users/me`, `PATCH /users/me`)
- Public reader profiles with privacy control (`GET /users/{username}`)
- Book search and pre-add synopsis preview through the free Open Library API
- Personal library with per-user reading status
- Reading progress and start/completion dates
- Book details and owner-managed reviews
- Personalized book recommendations (`GET /recommendations`) based on ratings, favorite genre, and reading history

## Technologies

- Python
- FastAPI
- PostgreSQL
- SQLAlchemy
- Pydantic
- Uvicorn
- Alembic
- React
- TypeScript
- Vite
- Bootstrap 5
- Docker & Docker Compose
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
- [x] Book details and reviews
- [x] User profiles
- [x] Recommendations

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
- Reading progress and start/completion dates implemented
- Owner-scoped book details and reviews implemented
- Editable user profiles, reading statistics, annual reading goals, and public reader profiles implemented
- Personalized book recommendations implemented (`GET /recommendations`)
- Initial API endpoints available
- React frontend for authentication, book search, synopsis previews, personal library filtering/sorting, reading progress, reading dates, book details, reviews, user profiles, and recommendations implemented

## Project structure

```text
backend/           FastAPI application, dependencies, tests, and Alembic migrations
frontend/          React, TypeScript, Vite, Bootstrap 5, and production NGINX config
docs/              Deployment and operational guides
compose.yaml       Development and integration-test Docker Compose services
compose.prod.yaml  Production-style Docker Compose stack (non-root images, NGINX reverse proxy)
.env.example       Template for local environment variables
.env               Local configuration (not committed)
```

## Run locally with Docker

Docker Compose starts PostgreSQL, runs Alembic migrations in a dedicated
`migrate` container, starts FastAPI once migrations succeed, and starts the
React frontend once `GET /health` reports the API is ready. All application
containers run as non-root users.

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
The React app is available at `http://localhost:5173`. Vite proxies API requests
through the frontend origin to the API container, avoiding CORS issues during
local development. Compose synchronizes frontend dependencies from the lockfile
on startup so an existing `node_modules` volume also receives newly added packages.
PostgreSQL is available to host tools at `localhost:5433` (override
`DB_PUBLISH_PORT` in `.env` if that port is also in use); containers connect to
it internally on port `5432`.

To run in the background, use `docker compose up --build -d`; view API logs with
`docker compose logs -f api`. Stop the services with `docker compose down`.
PostgreSQL data persists in a Docker volume when the services are stopped.

To build and run the production-style stack (multi-stage `prod` targets with
unprivileged NGINX serving the built React bundle and proxying `/api` to FastAPI,
without exposing PostgreSQL or FastAPI directly):

```bash
docker compose -f compose.prod.yaml up --build -d
```

The production-style app is available at `http://localhost:8080` (override
`APP_PORT` in `.env` if needed). In production (`APP_ENV=production`), FastAPI
enforces a strong `SECRET_KEY` (32+ characters) and non-default `DB_PASSWORD`,
adds security headers, and rate-limits authentication, signup, search,
recommendations, and metadata enrichment.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for a step-by-step guide to
deploying with HTTPS on a VPS or managed PaaS.

To try the profile endpoint, create a user with `POST /users`, sign in with
`POST /auth/login`, then call `GET /users/me` with the returned access token as a
Bearer token. In `/docs`, click **Authorize** and enter the token to try the
protected endpoints.

## Book search and personal library

Book search uses the free Open Library Search API and does not require an API key.
After signing in, search with `GET /books/search?q=the+hobbit` using the JWT
Bearer token. Choose a result and send its `open_library_id` to `POST /library`
with the same token. The backend verifies the work exists in Open Library and
uses the provider's metadata.

```json
{"open_library_id": "OL27482W"}
```

Authenticated library endpoints:

- `GET /books/{open_library_id}` returns a preview of an Open Library work
  (including its synopsis, subjects, metadata, and any existing reviews in
  Book Tracker) before adding it to your library, enriching missing fields via
  Google Books and Wikipedia when needed.
- `POST /library/{entry_id}/enrich` completes missing metadata (authors,
  synopsis, cover, pages, ISBN, publication year) on an existing library book
  using Open Library, Google Books, and Wikipedia fallbacks.
- `GET /recommendations` returns personalized Open Library book recommendations
  (supports optional `limit` query parameter) based on your highly rated
  authors, favorite genre, and active library, excluding books you already own.
- `POST /library` adds a book with optional initial `status` (defaults to
  `want_to_read`). Adding as `reading` sets today's start date; adding as
  `finished` records today's finish date and sets `current_page` to 100% of
  known total pages.
- `GET /library` lists the signed-in user's books (supports optional `status`,
  `limit`, and `offset` query parameters).
- `GET /library/{entry_id}` returns the book, authors, reading data, and reviews.
- `PATCH /library/{entry_id}` updates a reading status, for example
  `{"status": "reading"}`. Supported statuses are `want_to_read`, `reading`,
  `finished`, `dropped`, and `on_hold`.
- `PATCH /library/{entry_id}/progress` updates the current page, for example
  `{"current_page": 42}`. Page numbers cannot be negative or exceed the known
  total page count. Progress starts reading automatically when the book is
  pending, on hold, or dropped.
- `PATCH /library/{entry_id}/dates` allows manual corrections. Send both
  `start_date` and `finish_date` (either can be `null`); future dates, an end
  before the start, or dates inconsistent with the status are rejected.
- Starting after `want_to_read` or `dropped` records today's start date.
  Resuming from `on_hold` preserves the previous start date. Finishing preserves
  the start date and records today's finish date. Returning to pending clears
  both dates.
- `DELETE /library/{entry_id}` removes a book from that user's library without
  deleting the shared catalog record.
- `GET /books/{book_id}/reviews` lists reviews for the catalog book (supports
  optional `limit` and `offset` query parameters).
- `POST /books/{book_id}/reviews` creates one review per user/book; it must
  contain a rating from 1 to 5, a comment, or both.
- `PUT /books/{book_id}/reviews/{review_id}` replaces the user's own review;
  `DELETE` on the same path removes it. Other users' reviews cannot be changed.
  Reviews remain attached to the shared catalog book if someone removes it from
  their personal library.

The frontend lives under `frontend/` and uses React, TypeScript, Vite, Bootstrap
5 for its responsive grid, and npm.
For local development outside Docker, use Node.js 24 LTS, then run `npm ci`
and `npm run dev` from that directory.

Review example:

```json
{
  "rating": 5,
  "content": "A great book.",
  "contains_spoilers": false
}
```

The backend unit tests use SQLite and do not need Docker:

```bash
cd backend
DB_USER=test DB_PASSWORD=test DB_HOST=localhost DB_PORT=5432 DB_NAME=test \
  SECRET_KEY=test ../venv/bin/python -m unittest discover -s tests -v
```

PostgreSQL integration tests use a separate Compose project and a temporary,
private database (no host port and no persistent volume). They apply Alembic
migrations, verify that existing statuses/dates/reviews survive the schema
upgrade, then test library/review behavior and PostgreSQL constraints:

```bash
docker compose -p book-tracker-integration --profile integration up \
  --build --abort-on-container-exit --exit-code-from integration-tests integration-tests
docker compose -p book-tracker-integration --profile integration down \
  --volumes --remove-orphans
```

The separate project name ensures the test command does not stop or reuse the
development database. Use the same `down` command to clean up if the test run
is interrupted. Rebuild the API image after changing backend dependencies;
application code is mounted into the development container.

# Book Tracker

Book Tracker is a full-stack web application built with **FastAPI**, **PostgreSQL**, and **React + TypeScript** that lets readers organize their personal library, track reading progress and re-reads, write spoiler-aware reviews, customize reader profiles, and discover new books.

## Features

### Reading & Library Management
- **Multi-provider catalog search & enrichment**: Search books through the free Open Library API, read full synopses before adding, and automatically fill missing metadata (authors, synopsis, covers, page counts, ISBN, publication year) with Google Books and Wikipedia (`es`/`en`) fallbacks.
- **Personal library & reading statuses**: Add books with an initial status (`want_to_read`, `reading`, `finished`, `on_hold`, `dropped`), filter by status or re-reads, search within your collection, and sort by recent, title, author, progress, rating, or publication year.
- **Progress, page counts & dates**: Track current page and completion percentage (100% automatically on finished books), update pages inline directly on reading cards, require/set edition `total_pages` for accurate pages-read tracking, and manage start/finish dates with validation.
- **Re-reading workflow**: Start new re-read cycles on finished books (`POST /library/{entry_id}/reread`) without losing history, track cycle counts, and view active/past re-reads in a dedicated **Re-reading** tab.
- **Large-library UX**: Workspace tabs (**My library**, **Re-reading**, **Discover**), **Grid / Compact List** view toggle (persisted in `localStorage`), pagination, and one-click **CSV export**.

### Social, Profiles & Discovery
- **Reviews & ratings**: 1–5 star ratings and owner-managed reviews with spoiler protection (`contains_spoilers`).
- **Reader profiles & reading stats**: Editable profile (`display_name`, `bio`, `favorite_genre`, annual reading goal, privacy toggle), reading statistics dashboard, and visitable public reader profiles (`GET /users/{username}`).
- **Mixed recommendations**: Personalized recommendations (`GET /recommendations`) blending authors from your library/ratings with `"For you"` discovery picks.

### Security, i18n & Operations
- **Authentication & account security**: JWT login, direct `bcrypt` password hashing, password change endpoint (`POST /users/me/password`), and sign-out confirmation dialog.
- **Bilingual UI & themes**: Instant **Spanish / English** (`ES` / `EN`) language toggle and **Light / Dark** editorial themes persisted in `localStorage`.
- **Production hardening & CI**: Non-root multi-stage Docker images (`dev` and `prod` targets with unprivileged NGINX), production config validation, security headers, sliding-window rate limiting, and GitHub Actions CI.

## Technologies

- **Backend**: Python 3.14, FastAPI, PostgreSQL, SQLAlchemy, Pydantic, Alembic, Uvicorn, bcrypt, PyJWT
- **Frontend**: React, TypeScript, Vite, Bootstrap 5, Vitest, React Testing Library, Oxlint
- **Infrastructure & CI**: Docker, Docker Compose, NGINX (`nginx-unprivileged`), GitHub Actions

## Roadmap

- [x] User creation, validation & `bcrypt` password hashing
- [x] JWT authentication & password change
- [x] Editable user profiles, reading stats, annual goals & public profiles
- [x] Open Library book search & pre-add synopsis previews
- [x] Multi-provider metadata enrichment (Open Library, Google Books, Wikipedia)
- [x] Personal library with status filtering, sorting, compact list view & pagination
- [x] Reading progress, inline page updates, total-pages validation & reading dates
- [x] Re-reading tracking & dedicated Re-reading workspace tab
- [x] Book details & spoiler-aware reviews
- [x] Personalized mixed recommendations
- [x] Spanish / English i18n, Light / Dark themes & CSV export
- [x] Automated backend unit/integration tests, frontend test suite & GitHub Actions CI
- [x] Production Docker stack, rate limiting, security headers & deployment guide

## Project Status

**v1 feature-complete** — ready for portfolio showcase, local use, and self-hosted or managed deployment.

## Project Structure

```text
.github/workflows/  GitHub Actions CI (backend unit, PostgreSQL integration, frontend, Docker)
backend/            FastAPI application, routers, services, schemas, tests, and Alembic migrations
frontend/           React, TypeScript, Vite, i18n, Vitest suite, and production NGINX config
docs/               Deployment and operational guides
compose.yaml        Development and integration-test Docker Compose services
compose.prod.yaml   Production-style Docker Compose stack (non-root images, NGINX reverse proxy)
.env.example        Template for local environment variables
.env                Local configuration (not committed)
```

## Run Locally with Docker

Docker Compose starts PostgreSQL, runs Alembic migrations in a dedicated `migrate` container, starts FastAPI once migrations succeed, and starts the React frontend once `GET /health` reports the API is ready. All application containers run as non-root users.

For a fresh clone, create `.env` once from the template and replace the example database password and secret key:

```bash
cp .env.example .env
```

From the repository root, run:

```bash
docker compose up --build
```

- **Frontend (React + Vite)**: `http://localhost:5173` (proxies API requests to FastAPI to avoid CORS issues in development)
- **Backend API (FastAPI)**: `http://localhost:8000`
- **Interactive API Docs (Swagger UI)**: `http://localhost:8000/docs`
- **PostgreSQL (host access)**: `localhost:5433` (override `DB_PUBLISH_PORT` in `.env` if needed; containers connect internally on port `5432`)

Useful commands:
- Run in the background: `docker compose up --build -d`
- Follow API logs: `docker compose logs -f api`
- Stop services (data persists in the Docker volume): `docker compose down`

### Production-Style Local Stack

Build and run the multi-stage `prod` targets (unprivileged NGINX serving the built React bundle and proxying `/api` to FastAPI, without exposing PostgreSQL or FastAPI directly):

```bash
docker compose -f compose.prod.yaml up --build -d
```

The production-style app is available at `http://localhost:8080` (override `APP_PORT` in `.env` if needed). When `APP_ENV=production`, FastAPI enforces a strong `SECRET_KEY` (32+ characters) and non-default `DB_PASSWORD`, adds security headers, and rate-limits authentication, signup, password changes, search, recommendations, and metadata enrichment.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for a step-by-step guide to deploying with HTTPS on a VPS or managed PaaS.

## API Overview

Authenticate by creating a user with `POST /users`, signing in with `POST /auth/login`, and sending the returned JWT as `Authorization: Bearer <token>` (or clicking **Authorize** in `/docs`).

### Health & Users
- `GET /health` — API and PostgreSQL readiness check.
- `POST /users` — Register a new user (`201 Created`).
- `POST /auth/login` — Sign in and receive a JWT access token.
- `GET /users/me` / `PATCH /users/me` — Read or update your profile, annual goal, favorite genre, and privacy settings.
- `POST /users/me/password` — Change your account password (`204 No Content`).
- `GET /users/{username}` — View a public reader profile, reading stats, shelves, and recent reviews.

### Catalog, Enrichment & Recommendations
- `GET /books/search?q=the+hobbit` — Search books via Open Library (with local catalog reuse).
- `GET /books/{open_library_id}` — Preview work details, synopsis, subjects, and Book Tracker reviews before adding (with Google Books and Wikipedia fallbacks).
- `GET /recommendations` — Personalized book recommendations (supports optional `limit`).

### Personal Library & Reviews
- `POST /library` — Add an Open Library book (`{"open_library_id": "OL27482W", "status": "want_to_read", "total_pages": 310}`). Adding as `reading` sets today's start date; adding as `finished` sets today's finish date and 100% progress.
- `GET /library` — List the signed-in user's books (supports optional `status`, `re_read`, `limit`, and `offset`).
- `GET /library/{entry_id}` — Book details, authors, reading data, and reviews.
- `PATCH /library/{entry_id}` — Update reading status (`want_to_read`, `reading`, `finished`, `on_hold`, `dropped`).
- `PATCH /library/{entry_id}/progress` — Update `current_page` (and optional `total_pages`). Automatically starts reading if pending, on hold, or dropped.
- `PATCH /library/{entry_id}/dates` — Manually adjust `start_date` and `finish_date` with status and future-date validation.
- `POST /library/{entry_id}/reread` — Start a new re-read cycle on a finished book (increments `re_read_count`, resets page to `0`, and moves status to `reading`).
- `POST /library/{entry_id}/enrich` — Fill missing metadata on an existing library entry using Open Library, Google Books, and Wikipedia.
- `DELETE /library/{entry_id}` — Remove a book from your library without deleting the shared catalog record.
- `GET /books/{book_id}/reviews` — List catalog reviews (supports optional `limit` and `offset`).
- `POST /books/{book_id}/reviews` — Create a review (rating 1–5, comment, or both, plus optional `contains_spoilers`).
- `PUT /books/{book_id}/reviews/{review_id}` / `DELETE /books/{book_id}/reviews/{review_id}` — Edit or delete your own review.

## Running Tests & Quality Checks

### Backend Unit Tests (SQLite, no Docker required)

```bash
cd backend
DB_USER=test DB_PASSWORD=test DB_HOST=localhost DB_PORT=5432 DB_NAME=test \
  SECRET_KEY=test ../venv/bin/python -m unittest discover -s tests -v
```

### Backend PostgreSQL Integration Tests

Uses an isolated Compose project and temporary database to apply Alembic migrations and verify constraints and end-to-end library/review behavior:

```bash
docker compose -p book-tracker-integration --profile integration up \
  --build --abort-on-container-exit --exit-code-from integration-tests integration-tests
docker compose -p book-tracker-integration --profile integration down \
  --volumes --remove-orphans
```

### Frontend Tests, Lint & Build (Node.js 24 LTS)

```bash
cd frontend
npm ci
npm test
npm run lint
npm run build
```

All four suites (backend unit tests, PostgreSQL integration tests, frontend lint/tests/build, and Docker Compose/image validation) also run automatically in GitHub Actions via [.github/workflows/ci.yml](.github/workflows/ci.yml).

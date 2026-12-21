# Book Tracker

Book Tracker is a full-stack web application built with **FastAPI**, **PostgreSQL**, and **React + TypeScript** that lets readers organize their personal library, track reading progress and re-reads, organize books into custom shelves, keep private reading notes and quotes, explore community ratings and reviews, import from Goodreads, and discover new books by title, author, or genre.

## Features

### Explore & Community
- **Standalone Explore / Community main page**: Browse global top-rated books, most shelved books, recent public reviews, and active public readers (`GET /community`).
- **Interactive community browser**: Click any community stat card (*Public readers*, *Catalog books*, *Reviews*, *Reading now*) to filter and paginate through all public entries (`GET /community/browse`).
- **Genre & catalog search**: Search Open Library by title, author, ISBN, or clickable genre chips (with Spanish/English subject normalization), read full synopses before adding, and enrich missing metadata via Google Books and Wikipedia (`es`/`en`) fallbacks.
- **Reader profiles & mixed recommendations**: Editable profile (`display_name`, `bio`, `favorite_genre`, annual goal, privacy toggle), public reader profiles (`GET /users/{username}`), and personalized mixed recommendations (`GET /recommendations`).

### Personal Library & Reading Experience
- **Personal reading dashboard (`Inicio` / `Home`)**: Spotlight for currently reading books and active re-reads with inline page updates, annual goal progress, quick stats, *Up next* shelf, and recommendation teaser.
- **Server-side pagination, search & sorting (`GET /library/page`)**: Fast SQL-backed filtering by status, re-reads, custom shelf, and title/author search; sorting by recent, title, author, progress, rating, or year; **Grid / Compact List** view toggle.
- **Custom shelves / tags**: Create color-coded shelves (`GET/POST/PATCH/DELETE /shelves`), assign multiple shelves per book (`PUT /library/{entry_id}/shelves`), and filter your library by shelf.
- **Private reading notes & quotes**: Save, edit, and delete private notes or serif-styled quotes with optional page numbers on any book (`/library/{entry_id}/notes`).
- **Re-reading & progress tracking**: 100% automatic completion on finished books, inline quick-page updates, required edition page counts before recording progress, manual reading dates, and full re-read cycle history (`POST /library/{entry_id}/reread`).
- **Goodreads & BookTracker CSV import / export**: Bulk-import Goodreads (`goodreads_library_export.csv`) or BookTracker CSV backups (`POST /library/import`) including statuses, re-reads, ratings, reviews, private notes, and custom shelves, plus one-click formula-safe CSV export.

### Security, i18n & Operations
- **Production authentication**: Short-lived JWT access tokens + rotating SHA-256-hashed 30-day refresh tokens (`POST /auth/refresh`) with replay-theft detection, server-side logout revocation (`POST /auth/logout`), password change (`POST /users/me/password`), and single-use expiring password reset tokens with optional SMTP delivery (`POST /auth/forgot-password`, `POST /auth/reset-password`).
- **Security hardening**: Strict Pydantic schemas (`extra="forbid"`), username format validation, LIKE wildcard escaping, security headers, sliding-window rate limiting, non-root multi-stage Docker images, and production config validation (`APP_ENV=production`).
- **Bilingual UI & themes**: Instant **Spanish / English** (`ES` / `EN`) toggle and **Light / Dark** editorial themes persisted in `localStorage`.

## Technologies

- **Backend**: Python 3.14, FastAPI, PostgreSQL 17, SQLAlchemy, Pydantic, Alembic, Uvicorn, bcrypt, PyJWT
- **Frontend**: React, TypeScript, Vite, Bootstrap 5, Vitest, React Testing Library, Oxlint
- **Infrastructure & CI**: Docker, Docker Compose, NGINX (`nginx-unprivileged`), GitHub Actions

## Roadmap

- [x] User accounts, validation, `bcrypt` hashing & JWT authentication
- [x] Rotating refresh tokens, logout revocation & password reset flow (with SMTP support)
- [x] Editable user profiles, reading stats, annual goals & public reader profiles
- [x] Standalone Explore / Community page with global ratings, public reviews & interactive browser
- [x] Open Library search by title/author/ISBN/genre & pre-add synopsis previews
- [x] Multi-provider metadata enrichment (Open Library, Google Books, Wikipedia)
- [x] Personal Home dashboard, server-side library pagination, search, sorting & Grid/Compact list views
- [x] Custom color-coded shelves/tags & private reading notes and quotes
- [x] Reading progress, inline quick-page updates, total-pages validation, dates & re-reading cycles
- [x] Spoiler-aware book reviews & personalized mixed recommendations
- [x] Goodreads & BookTracker CSV import and formula-safe CSV export
- [x] Spanish / English i18n, Light / Dark editorial themes & sign-out confirmation
- [x] Automated backend unit/PostgreSQL integration tests, frontend Vitest suite & GitHub Actions CI
- [x] Production Docker stack, rate limiting, security headers & deployment guide

## Project Status

**v2 feature-complete & production-hardened** — ready for live deployment and portfolio showcase.

## Project Structure

```text
.github/workflows/  GitHub Actions CI (backend unit, PostgreSQL integration, frontend, Docker)
backend/            FastAPI application, routers, services, schemas, tests, and Alembic migrations
frontend/           React, TypeScript, Vite, i18n, Vitest suite, and production NGINX config
docs/               Deployment and operational guides
compose.yaml        Development and integration-test Docker Compose services
compose.prod.yaml   Production-style Docker Compose stack (non-root images, NGINX reverse proxy)
.env.example        Template for local and production environment variables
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

- **Frontend (React + Vite)**: `http://localhost:5173` (proxies `/api` requests to FastAPI)
- **Backend API (FastAPI)**: `http://localhost:8000`
- **Interactive API Docs (Swagger UI)**: `http://localhost:8000/docs`
- **PostgreSQL (host access)**: `localhost:5433` (override `DB_PUBLISH_PORT` in `.env` if needed; containers connect internally on port `5432`)

Useful commands:
- Run in the background: `docker compose up --build -d`
- Apply new migrations to an already-running stack: `docker compose run --rm migrate`
- Follow API logs: `docker compose logs -f api`
- Stop services (data persists in the Docker volume): `docker compose down`

### Production-Style Local Stack

Build and run the multi-stage `prod` targets (unprivileged NGINX serving the built React bundle and proxying `/api` to FastAPI, without exposing PostgreSQL or FastAPI directly):

```bash
docker compose -f compose.prod.yaml up --build -d
```

The production-style app is available at `http://localhost:8080` (override `APP_PORT` in `.env` if needed). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for a step-by-step guide to deploying with HTTPS on a VPS or managed PaaS.

## API Overview

Authenticate by creating a user with `POST /users`, signing in with `POST /auth/login`, and sending the returned JWT as `Authorization: Bearer <token>` (or clicking **Authorize** in `/docs`).

### Health, Auth & Users
- `GET /health` — API and PostgreSQL readiness check.
- `POST /users` — Register a new user (`201 Created`).
- `POST /auth/login` — Sign in and receive `access_token` + rotating `refresh_token`.
- `POST /auth/refresh` — Rotate refresh token and issue a fresh token pair.
- `POST /auth/logout` — Revoke a refresh token (`204 No Content`).
- `POST /auth/forgot-password` / `POST /auth/reset-password` — Non-enumerating password reset flow.
- `GET /users/me` / `PATCH /users/me` — Read or update your profile, annual goal, favorite genre, and privacy settings.
- `POST /users/me/password` — Change your account password and revoke existing refresh tokens (`204 No Content`).
- `GET /users/{username}` — View a public reader profile, reading stats, shelves, and recent reviews.

### Community, Catalog & Recommendations
- `GET /community` — Global stats, top-rated books, most shelved books, recent public reviews, and active public readers.
- `GET /community/browse?section=books|readers|reviews|reading` — Searchable, paginated community directory.
- `GET /books/search?q=...&genre=...` — Search Open Library by keyword, author, ISBN, and/or genre.
- `GET /books/{open_library_id}` — Preview work details, synopsis, subjects, and Book Tracker reviews before adding.
- `GET /recommendations` — Personalized mixed book recommendations (supports optional `limit`).

### Personal Library, Shelves, Notes & Reviews
- `POST /library` — Add an Open Library book with optional initial `status` and `total_pages`.
- `POST /library/import` — Bulk-import a Goodreads or BookTracker CSV file (books, shelves, reviews, private notes).
- `GET /library/page` — Paginated library entries with SQL filtering (`status`, `re_read`, `shelf_id`, `q`), sorting (`sort`), library-wide `counts`, and `owned_open_library_ids`.
- `GET /library` — List library entries (supports `status`, `re_read`, `shelf_id`, `q`, `sort`, `limit`, `offset`).
- `GET /library/{entry_id}` — Book details, authors, shelves, reading data, private notes, and catalog reviews.
- `PATCH /library/{entry_id}` — Update reading status (`want_to_read`, `reading`, `finished`, `on_hold`, `dropped`).
- `PATCH /library/{entry_id}/progress` — Update `current_page` (and optional `total_pages`).
- `PATCH /library/{entry_id}/dates` — Manually adjust `start_date` and `finish_date`.
- `POST /library/{entry_id}/reread` — Start a new re-read cycle on a finished book.
- `POST /library/{entry_id}/enrich` — Fill missing metadata via Open Library, Google Books, and Wikipedia.
- `PUT /library/{entry_id}/shelves` — Assign custom shelves to a library entry.
- `DELETE /library/{entry_id}` — Remove a book from your library.
- `GET/POST/PATCH/DELETE /shelves` — Manage custom color-coded shelves.
- `GET/POST/PATCH/DELETE /library/{entry_id}/notes` — Manage private reading notes and quotes.
- `GET/POST/PUT/DELETE /books/{book_id}/reviews` — List and manage spoiler-aware book reviews.

## Running Tests & Quality Checks

### Backend Unit Tests (SQLite, no Docker required)

```bash
cd backend
DB_USER=test DB_PASSWORD=test DB_HOST=localhost DB_PORT=5432 DB_NAME=test \
  SECRET_KEY=test ../venv/bin/python -m unittest discover -s tests -v
```

### Backend PostgreSQL Integration Tests

Uses an isolated Compose project and temporary database to apply all Alembic migrations and verify PostgreSQL constraints and end-to-end library/review behavior:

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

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

### Planned

- Protect user and library endpoints with JWT
- Search books using an external API
- Personal library management
- Reading status:
  - Want to Read
  - Reading
  - Read
  - Dropped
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
- [ ] Book search API integration
- [ ] Personal library
- [ ] Reading status tracking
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
- Other business endpoints are not protected by JWT yet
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
protected endpoint.

Changing the application connection does not copy data from an existing MySQL
database. Existing records must be migrated separately before switching over.

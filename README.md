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
- Existing business endpoints are not protected by JWT yet
- Initial API endpoints available

## Local development with PostgreSQL

The database runs in Docker, while the API can run directly on Ubuntu.

1. Copy `.env.example` to `.env` and set a private `DB_PASSWORD` and `SECRET_KEY`.
2. Create a virtual environment and install dependencies:
   `python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt`.
3. Start PostgreSQL: `docker compose up -d db`.
4. Apply migrations: `.venv/bin/alembic upgrade head`.
5. Start the API: `.venv/bin/uvicorn app.main:app --reload`.

The example environment uses `DB_HOST=localhost` for an API running on the host.
If you later run the API in Docker Compose as well, use the PostgreSQL service
name (`db`) for `DB_HOST`.

Changing the application connection does not copy data from an existing MySQL
database. Existing records must be migrated separately before switching over.

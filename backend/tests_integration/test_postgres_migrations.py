import unittest
from datetime import datetime, timezone

from alembic import command
from alembic.config import Config
from sqlalchemy import text

from app.database.session import engine


class PostgreSQLMigrationTests(unittest.TestCase):
    def test_existing_library_data_survives_status_and_date_migration(self):
        config = Config("alembic.ini")
        command.downgrade(config, "c19bdc77bad5")

        now = datetime.now(timezone.utc).replace(tzinfo=None)
        with engine.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO users "
                    "(username, email, hashed_password, created_at, updated_at) "
                    "VALUES ('migration-reader', 'migration@example.com', "
                    "'hash', :now, :now)"
                ),
                {"now": now},
            )
            user_id = connection.execute(
                text("SELECT id FROM users WHERE username = 'migration-reader'")
            ).scalar_one()

            for index, status in enumerate(("READ", "RE_READING"), start=1):
                connection.execute(
                    text(
                        "INSERT INTO books "
                        "(source, title, created_at, updated_at) "
                        "VALUES ('test', :title, :now, :now)"
                    ),
                    {"title": f"Migration book {index}", "now": now},
                )
                book_id = connection.execute(
                    text("SELECT id FROM books WHERE title = :title"),
                    {"title": f"Migration book {index}"},
                ).scalar_one()
                connection.execute(
                    text(
                        "INSERT INTO library "
                        "(user_id, book_id, status, current_page, re_read_count, "
                        "started_reading_at, finished_reading_at, added_at, updated_at) "
                        "VALUES (:user_id, :book_id, :status, 12, 0, :start, :finish, "
                        ":now, :now)"
                    ),
                    {
                        "user_id": user_id,
                        "book_id": book_id,
                        "status": status,
                        "start": datetime(2020, 1, index),
                        "finish": datetime(2020, 2, index),
                        "now": now,
                    },
                )

            connection.execute(
                text(
                    "INSERT INTO reviews "
                    "(user_id, book_id, content, contains_spoilers, created_at, updated_at) "
                    "SELECT :user_id, id, 'Legacy review', false, :now, :now "
                    "FROM books WHERE title = 'Migration book 1'"
                ),
                {"user_id": user_id, "now": now},
            )

        command.upgrade(config, "head")

        with engine.connect() as connection:
            migrated = connection.execute(
                text(
                    "SELECT status::text, start_date, finish_date "
                    "FROM library ORDER BY book_id"
                )
            ).all()
            self.assertEqual(
                migrated,
                [
                    ("FINISHED", datetime(2020, 1, 1).date(), datetime(2020, 2, 1).date()),
                    ("READING", datetime(2020, 1, 2).date(), datetime(2020, 2, 2).date()),
                ],
            )
            review = connection.execute(
                text("SELECT content, rating FROM reviews")
            ).one()
            self.assertEqual(review, ("Legacy review", None))
            self.assertEqual(
                connection.execute(
                    text("SELECT version_num FROM alembic_version")
                ).scalar_one(),
                "8c4d2e6f91a0",
            )


if __name__ == "__main__":
    unittest.main()

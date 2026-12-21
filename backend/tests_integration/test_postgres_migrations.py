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
                    "INSERT INTO authors (name, created_at, updated_at) "
                    "VALUES ('Duplicate Author', :now, :now), "
                    "('Duplicate Author', :now, :now)"
                ),
                {"now": now},
            )
            author_ids = connection.execute(
                text("SELECT id FROM authors WHERE name = 'Duplicate Author' ORDER BY id")
            ).scalars().all()
            first_book_id = connection.execute(
                text("SELECT id FROM books WHERE title = 'Migration book 1'")
            ).scalar_one()
            for author_id in author_ids:
                connection.execute(
                    text(
                        "INSERT INTO book_authors "
                        "(book_id, author_id, contribution_type, created_at) "
                        "VALUES (:book_id, :author_id, 'Author', :now)"
                    ),
                    {"book_id": first_book_id, "author_id": author_id, "now": now},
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
            author_count = connection.execute(
                text("SELECT COUNT(*) FROM authors WHERE name = 'Duplicate Author'")
            ).scalar_one()
            self.assertEqual(author_count, 1)
            link_count = connection.execute(
                text(
                    "SELECT COUNT(*) FROM book_authors ba "
                    "JOIN authors a ON a.id = ba.author_id "
                    "WHERE a.name = 'Duplicate Author'"
                )
            ).scalar_one()
            self.assertEqual(link_count, 1)
            has_library_rating = connection.execute(
                text(
                    "SELECT EXISTS ("
                    "SELECT 1 FROM information_schema.columns "
                    "WHERE table_name = 'library' AND column_name = 'rating'"
                    ")"
                )
            ).scalar_one()
            self.assertFalse(has_library_rating)
            profile_row = connection.execute(
                text(
                    "SELECT display_name, bio, favorite_genre, annual_reading_goal, is_public "
                    "FROM users WHERE username = 'migration-reader'"
                )
            ).one()
            self.assertEqual(profile_row, (None, None, None, None, True))
            for table_name in (
                "shelves",
                "library_shelves",
                "reading_notes",
                "refresh_tokens",
                "password_reset_tokens",
            ):
                table_exists = connection.execute(
                    text(
                        "SELECT EXISTS ("
                        "SELECT 1 FROM information_schema.tables "
                        "WHERE table_name = :table_name"
                        ")"
                    ),
                    {"table_name": table_name},
                ).scalar_one()
                self.assertTrue(table_exists, f"Missing migrated table: {table_name}")
            self.assertEqual(
                connection.execute(
                    text("SELECT version_num FROM alembic_version")
                ).scalar_one(),
                "d2b8f4e6190c",
            )


if __name__ == "__main__":
    unittest.main()

"""harden library, authors, and timestamp columns

Revision ID: 9d3e7b1c42f1
Revises: 8c4d2e6f91a0
Create Date: 2026-12-21 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9d3e7b1c42f1"
down_revision: Union[str, Sequence[str], None] = "8c4d2e6f91a0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TIMESTAMP_COLUMNS = (
    ("users", "created_at"),
    ("users", "updated_at"),
    ("books", "created_at"),
    ("books", "updated_at"),
    ("authors", "created_at"),
    ("authors", "updated_at"),
    ("book_authors", "created_at"),
    ("library", "added_at"),
    ("library", "updated_at"),
    ("reviews", "created_at"),
    ("reviews", "updated_at"),
)


def upgrade() -> None:
    op.drop_column("library", "rating")

    op.execute(
        """
        WITH canonical AS (
            SELECT name, MIN(id) AS keep_id
            FROM authors
            GROUP BY name
        )
        UPDATE book_authors AS ba
        SET author_id = c.keep_id
        FROM authors AS a
        JOIN canonical AS c ON c.name = a.name
        WHERE ba.author_id = a.id
          AND ba.author_id <> c.keep_id
        """
    )
    op.execute(
        """
        DELETE FROM book_authors
        WHERE id NOT IN (
            SELECT MIN(id)
            FROM book_authors
            GROUP BY book_id, author_id
        )
        """
    )
    op.execute(
        """
        DELETE FROM authors
        WHERE id NOT IN (
            SELECT MIN(id)
            FROM authors
            GROUP BY name
        )
        """
    )

    op.create_unique_constraint("uq_authors_name", "authors", ["name"])
    op.create_unique_constraint(
        "uq_book_authors_book_author",
        "book_authors",
        ["book_id", "author_id"],
    )

    for table_name, column_name in TIMESTAMP_COLUMNS:
        op.alter_column(
            table_name,
            column_name,
            existing_type=sa.DateTime(),
            type_=sa.DateTime(timezone=True),
            postgresql_using=f"{column_name} AT TIME ZONE 'UTC'",
        )


def downgrade() -> None:
    for table_name, column_name in TIMESTAMP_COLUMNS:
        op.alter_column(
            table_name,
            column_name,
            existing_type=sa.DateTime(timezone=True),
            type_=sa.DateTime(),
            postgresql_using=f"{column_name} AT TIME ZONE 'UTC'",
        )

    op.drop_constraint(
        "uq_book_authors_book_author",
        "book_authors",
        type_="unique",
    )
    op.drop_constraint("uq_authors_name", "authors", type_="unique")
    op.add_column("library", sa.Column("rating", sa.Integer(), nullable=True))

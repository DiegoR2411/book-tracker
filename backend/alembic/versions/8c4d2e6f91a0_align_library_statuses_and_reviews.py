"""align library statuses, dates, and reviews

Revision ID: 8c4d2e6f91a0
Revises: c19bdc77bad5
Create Date: 2026-12-19 17:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "8c4d2e6f91a0"
down_revision: Union[str, Sequence[str], None] = "c19bdc77bad5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "CREATE TYPE readingstatus_new AS ENUM "
        "('WANT_TO_READ', 'READING', 'ON_HOLD', 'FINISHED', 'DROPPED')"
    )
    op.execute(
        "ALTER TABLE library ALTER COLUMN status TYPE readingstatus_new "
        "USING (CASE status::text "
        "WHEN 'READ' THEN 'FINISHED' "
        "WHEN 'RE_READING' THEN 'READING' "
        "ELSE status::text END)::readingstatus_new"
    )
    op.execute("DROP TYPE readingstatus")
    op.execute("ALTER TYPE readingstatus_new RENAME TO readingstatus")

    op.alter_column(
        "library",
        "started_reading_at",
        new_column_name="start_date",
        existing_type=sa.DateTime(),
    )
    op.alter_column(
        "library",
        "finished_reading_at",
        new_column_name="finish_date",
        existing_type=sa.DateTime(),
    )
    op.alter_column(
        "library",
        "start_date",
        existing_type=sa.DateTime(),
        type_=sa.Date(),
        postgresql_using="start_date::date",
    )
    op.alter_column(
        "library",
        "finish_date",
        existing_type=sa.DateTime(),
        type_=sa.Date(),
        postgresql_using="finish_date::date",
    )

    op.alter_column("reviews", "content", existing_type=sa.Text(), nullable=True)
    op.add_column("reviews", sa.Column("rating", sa.Integer(), nullable=True))
    op.create_check_constraint(
        "ck_reviews_rating_range",
        "reviews",
        "rating IS NULL OR (rating >= 1 AND rating <= 5)",
    )
    op.create_unique_constraint(
        "uq_review_user_book",
        "reviews",
        ["user_id", "book_id"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_review_user_book", "reviews", type_="unique")
    op.drop_constraint("ck_reviews_rating_range", "reviews", type_="check")
    op.drop_column("reviews", "rating")
    op.execute("UPDATE reviews SET content = '' WHERE content IS NULL")
    op.alter_column("reviews", "content", existing_type=sa.Text(), nullable=False)

    op.alter_column(
        "library",
        "start_date",
        existing_type=sa.Date(),
        type_=sa.DateTime(),
        postgresql_using="start_date::timestamp",
    )
    op.alter_column(
        "library",
        "finish_date",
        existing_type=sa.Date(),
        type_=sa.DateTime(),
        postgresql_using="finish_date::timestamp",
    )
    op.alter_column(
        "library",
        "start_date",
        new_column_name="started_reading_at",
        existing_type=sa.DateTime(),
    )
    op.alter_column(
        "library",
        "finish_date",
        new_column_name="finished_reading_at",
        existing_type=sa.DateTime(),
    )

    op.execute(
        "CREATE TYPE readingstatus_old AS ENUM "
        "('WANT_TO_READ', 'READING', 'RE_READING', 'ON_HOLD', 'READ', 'DROPPED')"
    )
    op.execute(
        "ALTER TABLE library ALTER COLUMN status TYPE readingstatus_old "
        "USING (CASE status::text "
        "WHEN 'FINISHED' THEN 'READ' "
        "ELSE status::text END)::readingstatus_old"
    )
    op.execute("DROP TYPE readingstatus")
    op.execute("ALTER TYPE readingstatus_old RENAME TO readingstatus")

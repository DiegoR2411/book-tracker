"""add custom shelves and reading notes

Revision ID: c7e2a5b9104d
Revises: a4f1c9e203b8
Create Date: 2026-12-21 13:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c7e2a5b9104d"
down_revision: Union[str, Sequence[str], None] = "a4f1c9e203b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "shelves",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=50), nullable=False),
        sa.Column(
            "color",
            sa.String(length=20),
            nullable=False,
            server_default="#2c528c",
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "name", name="uq_shelves_user_name"),
    )
    op.create_index("ix_shelves_user_id", "shelves", ["user_id"], unique=False)

    op.create_table(
        "library_shelves",
        sa.Column("library_id", sa.Integer(), nullable=False),
        sa.Column("shelf_id", sa.Integer(), nullable=False),
        sa.Column("added_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["library_id"], ["library.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["shelf_id"], ["shelves.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("library_id", "shelf_id"),
    )

    op.create_table(
        "reading_notes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("library_id", sa.Integer(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("page_number", sa.Integer(), nullable=True),
        sa.Column(
            "is_quote",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "page_number IS NULL OR page_number >= 0",
            name="ck_reading_notes_page_non_negative",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["library_id"], ["library.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_reading_notes_user_id",
        "reading_notes",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "ix_reading_notes_library_id",
        "reading_notes",
        ["library_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_reading_notes_library_id", table_name="reading_notes")
    op.drop_index("ix_reading_notes_user_id", table_name="reading_notes")
    op.drop_table("reading_notes")
    op.drop_table("library_shelves")
    op.drop_index("ix_shelves_user_id", table_name="shelves")
    op.drop_table("shelves")

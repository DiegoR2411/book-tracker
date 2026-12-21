"""add user profile fields

Revision ID: a4f1c9e203b8
Revises: 9d3e7b1c42f1
Create Date: 2026-12-21 10:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a4f1c9e203b8"
down_revision: Union[str, Sequence[str], None] = "9d3e7b1c42f1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("display_name", sa.String(length=80), nullable=True))
    op.add_column("users", sa.Column("bio", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("favorite_genre", sa.String(length=60), nullable=True))
    op.add_column("users", sa.Column("annual_reading_goal", sa.Integer(), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "is_public",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
    )
    op.create_check_constraint(
        "ck_users_annual_reading_goal_positive",
        "users",
        "annual_reading_goal IS NULL OR annual_reading_goal >= 1",
    )


def downgrade() -> None:
    op.drop_constraint("ck_users_annual_reading_goal_positive", "users", type_="check")
    op.drop_column("users", "is_public")
    op.drop_column("users", "annual_reading_goal")
    op.drop_column("users", "favorite_genre")
    op.drop_column("users", "bio")
    op.drop_column("users", "display_name")

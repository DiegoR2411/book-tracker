from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, Integer, String, Text, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base

if TYPE_CHECKING:
    from app.models.auth_token import PasswordResetToken, RefreshToken
    from app.models.library import Library
    from app.models.reading_note import ReadingNote
    from app.models.review import Review
    from app.models.shelf import Shelf


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "annual_reading_goal IS NULL OR annual_reading_goal >= 1",
            name="ck_users_annual_reading_goal_positive",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True
    )

    username: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        nullable=False
    )

    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False
    )

    hashed_password: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    display_name: Mapped[str | None] = mapped_column(
        String(80),
        nullable=True
    )

    bio: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )

    favorite_genre: Mapped[str | None] = mapped_column(
        String(60),
        nullable=True
    )

    annual_reading_goal: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True
    )

    is_public: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=true()
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False
    )

    library_entries: Mapped[list["Library"]] = relationship(
        "Library",
        back_populates="user"
    )
    reviews: Mapped[list["Review"]] = relationship(
        "Review",
        back_populates="user"
    )
    shelves: Mapped[list["Shelf"]] = relationship(
        "Shelf",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    reading_notes: Mapped[list["ReadingNote"]] = relationship(
        "ReadingNote",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    refresh_tokens: Mapped[list["RefreshToken"]] = relationship(
        "RefreshToken",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    password_reset_tokens: Mapped[list["PasswordResetToken"]] = relationship(
        "PasswordResetToken",
        back_populates="user",
        cascade="all, delete-orphan",
    )
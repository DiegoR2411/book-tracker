from datetime import date, datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base
from app.enums.reading_status import ReadingStatus

if TYPE_CHECKING:
    from app.models.user import User
    from app.models.book import Book
    from app.models.reading_note import ReadingNote
    from app.models.shelf import LibraryShelf


class Library(Base):
    __tablename__ = "library"

    __table_args__ = (
        UniqueConstraint("user_id", "book_id"),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False
    )

    book_id: Mapped[int] = mapped_column(
        ForeignKey("books.id", ondelete="CASCADE"),
        nullable=False
    )

    status: Mapped[ReadingStatus] = mapped_column(
        Enum(ReadingStatus),
        nullable=False,
        default=ReadingStatus.WANT_TO_READ
    )

    current_page: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    re_read_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    start_date: Mapped[date | None] = mapped_column(
        Date,
        nullable=True
    )

    finish_date: Mapped[date | None] = mapped_column(
        Date,
        nullable=True
    )

    added_at: Mapped[datetime] = mapped_column(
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

    user: Mapped["User"] = relationship(
        "User",
        back_populates="library_entries"
    )
    book: Mapped["Book"] = relationship(
        "Book",
        back_populates="library_entries"
    )
    shelf_links: Mapped[list["LibraryShelf"]] = relationship(
        "LibraryShelf",
        back_populates="library_entry",
        cascade="all, delete-orphan",
    )
    notes: Mapped[list["ReadingNote"]] = relationship(
        "ReadingNote",
        back_populates="library_entry",
        cascade="all, delete-orphan",
    )
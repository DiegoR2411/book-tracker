from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.exceptions.books import LibraryEntryNotFoundError
from app.exceptions.shelves import (
    ReadingNoteNotFoundError,
    ShelfAlreadyExistsError,
    ShelfNotFoundError,
)
from app.models.library import Library
from app.models.reading_note import ReadingNote
from app.models.shelf import LibraryShelf, Shelf
from app.models.user import User
from app.schemas.shelves import (
    ReadingNoteCreateRequest,
    ReadingNoteResponse,
    ReadingNoteUpdateRequest,
    ShelfCreateRequest,
    ShelfResponse,
    ShelfUpdateRequest,
)


class ShelfService:
    def list_shelves(self, db: Session, user: User) -> list[ShelfResponse]:
        shelves = db.scalars(
            select(Shelf)
            .options(selectinload(Shelf.library_links))
            .where(Shelf.user_id == user.id)
            .order_by(func.lower(Shelf.name).asc(), Shelf.id.asc())
        ).all()
        return [_to_shelf_response(shelf) for shelf in shelves]

    def create_shelf(
        self,
        db: Session,
        user: User,
        payload: ShelfCreateRequest,
    ) -> ShelfResponse:
        existing = db.scalar(
            select(Shelf).where(
                Shelf.user_id == user.id,
                func.lower(Shelf.name) == payload.name.lower(),
            )
        )
        if existing is not None:
            raise ShelfAlreadyExistsError

        shelf = Shelf(
            user_id=user.id,
            name=payload.name,
            color=payload.color,
        )
        db.add(shelf)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise ShelfAlreadyExistsError from exc
        db.refresh(shelf)
        return ShelfResponse(
            id=shelf.id,
            name=shelf.name,
            color=shelf.color,
            book_count=0,
            created_at=shelf.created_at,
        )

    def update_shelf(
        self,
        db: Session,
        user: User,
        shelf_id: int,
        payload: ShelfUpdateRequest,
    ) -> ShelfResponse:
        shelf = db.scalar(
            select(Shelf)
            .options(selectinload(Shelf.library_links))
            .where(Shelf.id == shelf_id, Shelf.user_id == user.id)
        )
        if shelf is None:
            raise ShelfNotFoundError

        if payload.name is not None and payload.name.lower() != shelf.name.lower():
            duplicate = db.scalar(
                select(Shelf).where(
                    Shelf.user_id == user.id,
                    func.lower(Shelf.name) == payload.name.lower(),
                    Shelf.id != shelf.id,
                )
            )
            if duplicate is not None:
                raise ShelfAlreadyExistsError
            shelf.name = payload.name
        elif payload.name is not None:
            shelf.name = payload.name

        if payload.color is not None:
            shelf.color = payload.color

        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise ShelfAlreadyExistsError from exc

        db.refresh(shelf)
        return _to_shelf_response(shelf)

    def delete_shelf(self, db: Session, user: User, shelf_id: int) -> None:
        shelf = db.scalar(
            select(Shelf).where(Shelf.id == shelf_id, Shelf.user_id == user.id)
        )
        if shelf is None:
            raise ShelfNotFoundError
        db.delete(shelf)
        db.commit()

    def replace_entry_shelves(
        self,
        db: Session,
        user: User,
        entry_id: int,
        shelf_ids: list[int],
    ) -> None:
        entry = db.scalar(
            select(Library)
            .options(selectinload(Library.shelf_links))
            .where(Library.id == entry_id, Library.user_id == user.id)
        )
        if entry is None:
            raise LibraryEntryNotFoundError

        unique_ids = list(dict.fromkeys(shelf_ids))
        if unique_ids:
            owned_ids = set(
                db.scalars(
                    select(Shelf.id).where(
                        Shelf.user_id == user.id,
                        Shelf.id.in_(unique_ids),
                    )
                ).all()
            )
            if len(owned_ids) != len(unique_ids):
                raise ShelfNotFoundError

        current_ids = {link.shelf_id for link in entry.shelf_links}
        target_ids = set(unique_ids)

        for link in list(entry.shelf_links):
            if link.shelf_id not in target_ids:
                db.delete(link)

        for shelf_id in unique_ids:
            if shelf_id not in current_ids:
                db.add(LibraryShelf(library_id=entry.id, shelf_id=shelf_id))

        db.commit()


class ReadingNoteService:
    def list_notes(
        self,
        db: Session,
        user: User,
        entry_id: int,
    ) -> list[ReadingNoteResponse]:
        entry = _get_owned_entry(db, user, entry_id)
        notes = db.scalars(
            select(ReadingNote)
            .where(
                ReadingNote.library_id == entry.id,
                ReadingNote.user_id == user.id,
            )
            .order_by(ReadingNote.created_at.desc(), ReadingNote.id.desc())
        ).all()
        return [_to_note_response(note) for note in notes]

    def create_note(
        self,
        db: Session,
        user: User,
        entry_id: int,
        payload: ReadingNoteCreateRequest,
    ) -> ReadingNoteResponse:
        entry = _get_owned_entry(db, user, entry_id)
        note = ReadingNote(
            user_id=user.id,
            library_id=entry.id,
            content=payload.content,
            page_number=payload.page_number,
            is_quote=payload.is_quote,
        )
        db.add(note)
        db.commit()
        db.refresh(note)
        return _to_note_response(note)

    def update_note(
        self,
        db: Session,
        user: User,
        entry_id: int,
        note_id: int,
        payload: ReadingNoteUpdateRequest,
    ) -> ReadingNoteResponse:
        entry = _get_owned_entry(db, user, entry_id)
        note = db.scalar(
            select(ReadingNote).where(
                ReadingNote.id == note_id,
                ReadingNote.library_id == entry.id,
                ReadingNote.user_id == user.id,
            )
        )
        if note is None:
            raise ReadingNoteNotFoundError

        fields_set = payload.model_fields_set
        if "content" in fields_set and payload.content is not None:
            note.content = payload.content
        if "page_number" in fields_set:
            note.page_number = payload.page_number
        if "is_quote" in fields_set and payload.is_quote is not None:
            note.is_quote = payload.is_quote

        db.commit()
        db.refresh(note)
        return _to_note_response(note)

    def delete_note(
        self,
        db: Session,
        user: User,
        entry_id: int,
        note_id: int,
    ) -> None:
        entry = _get_owned_entry(db, user, entry_id)
        note = db.scalar(
            select(ReadingNote).where(
                ReadingNote.id == note_id,
                ReadingNote.library_id == entry.id,
                ReadingNote.user_id == user.id,
            )
        )
        if note is None:
            raise ReadingNoteNotFoundError
        db.delete(note)
        db.commit()


def _get_owned_entry(db: Session, user: User, entry_id: int) -> Library:
    entry = db.scalar(
        select(Library).where(Library.id == entry_id, Library.user_id == user.id)
    )
    if entry is None:
        raise LibraryEntryNotFoundError
    return entry


def _to_shelf_response(shelf: Shelf) -> ShelfResponse:
    return ShelfResponse(
        id=shelf.id,
        name=shelf.name,
        color=shelf.color,
        book_count=len(shelf.library_links),
        created_at=shelf.created_at,
    )


def _to_note_response(note: ReadingNote) -> ReadingNoteResponse:
    return ReadingNoteResponse(
        id=note.id,
        library_id=note.library_id,
        content=note.content,
        page_number=note.page_number,
        is_quote=note.is_quote,
        created_at=note.created_at,
        updated_at=note.updated_at,
    )

from app.services.library import LibraryService


def get_library_service() -> LibraryService:
    return LibraryService()

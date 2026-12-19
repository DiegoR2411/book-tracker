class BookCatalogUnavailableError(Exception):
    pass


class BookCatalogTimeoutError(Exception):
    pass


class BookAlreadyInLibraryError(Exception):
    pass


class LibraryEntryNotFoundError(Exception):
    pass


class ReadingProgressOutOfRangeError(Exception):
    pass

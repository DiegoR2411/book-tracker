class BookCatalogUnavailableError(Exception):
    pass


class BookCatalogTimeoutError(Exception):
    pass


class BookAlreadyInLibraryError(Exception):
    pass


class LibraryEntryNotFoundError(Exception):
    pass


class CatalogBookNotFoundError(Exception):
    pass


class ReadingProgressOutOfRangeError(Exception):
    pass


class TotalPagesRequiredError(Exception):
    pass


class ReadingDatesInconsistentError(Exception):
    pass


class BookNotFinishedForRereadError(Exception):
    pass

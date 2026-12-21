class UsernameAlreadyExistsError(Exception):
    """Raised when trying to create a user with an existing username."""


class EmailAlreadyExistsError(Exception):
    """Raised when trying to create a user with an existing email."""


class UserNotFoundError(Exception):
    """Raised when a requested user profile does not exist or is private."""

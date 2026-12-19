from enum import Enum


class ReadingStatus(str, Enum):
    WANT_TO_READ = "want_to_read"
    READING = "reading"
    ON_HOLD = "on_hold"
    FINISHED = "finished"
    DROPPED = "dropped"
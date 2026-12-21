from pydantic import BaseModel, ConfigDict, Field


class CsvImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    csv_content: str = Field(min_length=1, max_length=2_000_000)
    import_shelves: bool = True
    import_reviews: bool = True
    import_notes: bool = True


class CsvImportErrorItem(BaseModel):
    row: int
    title: str | None = None
    reason: str


class CsvImportSummaryResponse(BaseModel):
    imported: int
    skipped_duplicates: int
    skipped_invalid: int
    shelves_created: int
    reviews_imported: int
    notes_imported: int
    errors: list[CsvImportErrorItem] = Field(default_factory=list)

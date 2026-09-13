# =============================================================================
# models/document.py — Pydantic Model for Document Metadata
# =============================================================================

# Import `datetime` from Python's built-in `datetime` module.
# `datetime` represents a specific point in time (date + time together),
# e.g. "2026-09-13 16:19:00". We'll use it to record when a file was uploaded.
from datetime import datetime

# Import `BaseModel` from Pydantic.
# Pydantic is a library that lets us define data "shapes" with types.
# Any class that inherits from `BaseModel` automatically gets:
#   - Data validation (wrong types are caught automatically)
#   - JSON serialization (easy to convert to/from JSON for API responses)
from pydantic import BaseModel


# =============================================================================
# DocumentMetadata — describes the data we store/return for every uploaded file
# =============================================================================

# Define a class called `DocumentMetadata` that inherits from Pydantic's `BaseModel`.
# Think of a class as a blueprint. Every uploaded document will create one
# "instance" (a filled-in copy) of this blueprint with its own values.
class DocumentMetadata(BaseModel):

    # Each line below is a "field" — a named slot that holds one piece of data.
    # The format is:  field_name: type
    # Pydantic will automatically validate that the value you put in each field
    # matches the declared type, and raise an error if it doesn't.

    document_id: str       # A unique identifier (UUID string) for this document,
                           # e.g. "3f2a7c1d-4e8b-4f9a-b3c2-1a2b3c4d5e6f"

    filename: str          # The original name of the uploaded file,
                           # e.g. "quarterly_report.pdf"

    file_type: str         # The file extension (lowercase), e.g. ".pdf" or ".docx"

    size_bytes: int        # The exact size of the file measured in bytes,
                           # e.g. 204800  (which equals 200 KB)

    storage_path: str      # The path on disk where the file was saved,
                           # e.g. "uploads/3f2a7c1d_quarterly_report.pdf"

    uploaded_at: datetime  # The exact date and time the file was uploaded.
                           # Using Python's `datetime` type means Pydantic will
                           # automatically format it correctly in the JSON output.

    status: str = "uploaded"  # The current processing status of the document.
                               # `= "uploaded"` sets a **default value**, so if you
                               # don't provide this field when creating the object,
                               # it will automatically be set to "uploaded".
                               # Later you might change this to "processing" or "done".


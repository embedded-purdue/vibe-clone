# =============================================================================
# services/ingestion.py — Logic for Saving Uploaded Files to Disk
# =============================================================================

# Import `uuid` — a built-in Python library that generates "universally unique
# identifiers" (UUIDs). These are long random strings like
# "3f2a7c1d-4e8b-4f9a-b3c2-1a2b3c4d5e6f" that are statistically guaranteed
# to be unique every time, so two files will never accidentally get the same name.
import uuid

# Import `Path` from Python's built-in `pathlib` library.
# `Path` is a modern, cross-platform way to work with file and folder paths.
# For example: Path("uploads") / "myfile.pdf" becomes "uploads/myfile.pdf"
# and works correctly on both Windows and Mac/Linux.
from pathlib import Path

# Import `datetime` and `timezone` from Python's built-in `datetime` module.
# `datetime.now(timezone.utc)` gives us the current date and time in UTC
# (Coordinated Universal Time), which is the standard way to store timestamps
# so they work correctly regardless of where the server is located.
from datetime import datetime, timezone

# Import `UploadFile` from FastAPI — this is the type that represents a file
# the user uploaded via an HTTP request. We import it here only for the type hint
# in the function signature, which helps editors like VS Code auto-complete our code.
from fastapi import UploadFile, HTTPException
import os

# Import our `DocumentMetadata` model from the models folder.
# This model defines the "shape" of the data we return after saving a file.
# By importing and returning this model, FastAPI can automatically validate
# and serialize our response as proper JSON.
from models.document import DocumentMetadata


# ── Define where uploaded files will be stored ────────────────────────────────

# Create a `Path` object pointing to the "uploads" folder.
# This folder is expected to already exist at:
#   document_ingestion/uploads/
# Using `Path` instead of a plain string makes it easy to combine paths later
# using the `/` operator (e.g., UPLOAD_DIR / "somefile.pdf").
UPLOAD_DIR = Path("uploads")


# ── The main ingestion function ────────────────────────────────────────────────

# Define an `async` function called `save_upload_file`.
# `async` means this function can pause and wait for slow things (like writing
# to disk) without blocking the entire server from handling other requests.
# Parameters:
#   - file:       the uploaded file object (from the HTTP request)
#   - contents:   the raw bytes of the file that were already read in the route
#   - file_size:  the number of bytes in the file (already computed in the route)
#   - extension:  the file's extension string, e.g. ".pdf" (already computed in the route)
# Return type annotation `-> DocumentMetadata` tells Python (and your editor)
# that this function will return a DocumentMetadata object when it finishes.
async def save_upload_file(
    file: UploadFile,    # The uploaded file object from the HTTP request
    extension: str,      # The file extension, e.g. ".pdf"
    max_size: int,       # Maximum allowed size for the file
) -> DocumentMetadata:   # This function returns a DocumentMetadata object

    # ── Step 1: Generate a unique document ID ─────────────────────────────────

    # `uuid.uuid4()` generates a random UUID (version 4).
    # Example output: UUID('3f2a7c1d-4e8b-4f9a-b3c2-1a2b3c4d5e6f')
    # We call `str(...)` to convert the UUID object into a plain string,
    # because we need a string to build the filename.
    document_id = str(uuid.uuid4())  # e.g. "3f2a7c1d-4e8b-4f9a-b3c2-1a2b3c4d5e6f"

    # ── Step 2: Build the filename ────────────────────────────────────────────

    # `file.filename` is the original name the user uploaded, e.g. "report.pdf".
    # `file.filename or "file"` is a safety fallback: if the filename is somehow
    # None or empty, we use the string "file" so the code doesn't crash.
    original_filename = file.filename or "file"  # e.g. "report.pdf"

    # Build the new filename by combining the unique ID and the original filename,
    # separated by an underscore. This makes each saved file completely unique
    # even if two people upload files with the exact same name.
    # Example: "3f2a7c1d-4e8b-4f9a-b3c2-1a2b3c4d5e6f_report.pdf"
    unique_filename = f"{document_id}_{original_filename}"  # "<uuid>_<original_name>"

    # ── Step 3: Build the full storage path ───────────────────────────────────

    # Combine the upload directory with the unique filename using the `/` operator.
    # `UPLOAD_DIR / unique_filename` is shorthand for joining two path pieces.
    # Example: Path("uploads") / "3f2a7c1d_report.pdf" → Path("uploads/3f2a7c1d_report.pdf")
    file_path = UPLOAD_DIR / unique_filename  # e.g. Path("uploads/3f2a7c1d_report.pdf")

    # ── Step 4: Write the file to disk via streaming ──────────────────────────

    # Write the file directly to disk in chunks to avoid OOM for large files.
    file_size = 0
    chunk_size = 1024 * 1024  # Read in 1MB chunks

    with file_path.open("wb") as output_file:  # Open (or create) the file for binary writing
        while True:
            chunk = await file.read(chunk_size)
            if not chunk:
                break
            
            output_file.write(chunk)
            file_size += len(chunk)
            
            if file_size > max_size:
                # If the file is too large, close and delete it, then raise error
                output_file.close()
                os.remove(file_path)
                raise HTTPException(
                    status_code=413,
                    detail="File exceeds 1GB size limit"
                )

    # ── Step 5: Capture the timestamp ─────────────────────────────────────────

    # Record the current date and time at the moment the upload was saved.
    # `timezone.utc` ensures the time is stored in UTC (universal time zone),
    # which avoids confusion when the server and user are in different time zones.
    uploaded_at = datetime.now(timezone.utc)  # e.g. datetime(2026, 9, 13, 20, 19, 37, tzinfo=utc)

    # ── Step 6: Build and return the DocumentMetadata object ──────────────────

    # Create a `DocumentMetadata` instance (a filled-in copy of our model blueprint)
    # with all the information we've gathered about this upload.
    # Pydantic will validate each field's type automatically. If something is wrong,
    # it will raise an error before the data is ever sent back to the client.
    return DocumentMetadata(
        document_id=document_id,          # The unique UUID we generated for this file
        filename=original_filename,       # The original filename the user uploaded
        file_type=extension,              # The file extension, e.g. ".pdf"
        size_bytes=file_size,             # The size of the file in bytes
        storage_path=str(file_path),      # Where on disk the file was saved (as a string)
        uploaded_at=uploaded_at,          # The timestamp of when the upload was saved
        status="uploaded",                # Initial status — the file has just been received
    )

# =============================================================================
# routes/upload.py — Handles File Upload Requests
# =============================================================================

# Import os to safely extract basenames from file paths
import os

# Import APIRouter, UploadFile, File, and HTTPException from FastAPI.
# - APIRouter: a mini-app that holds a group of related endpoints
# - UploadFile:  the special type that represents an incoming uploaded file
# - File:        a helper that marks a parameter as a file field in the request
# - HTTPException: lets us send back an error response with a specific HTTP status code
from fastapi import APIRouter, UploadFile, File, HTTPException

# Import our ingestion service function.
# This function lives in services/ingestion.py and handles saving the file to disk.
# By keeping that logic in a separate file, our route stays clean and easy to read.
from services.ingestion import save_upload_file

# Import our DocumentMetadata model.
# We use it as the declared `response_model` so FastAPI automatically:
#   1. Validates that our response has all the right fields and types
#   2. Generates accurate API documentation at /docs
#   3. Strips out any extra fields we didn't intend to expose
from models.document import DocumentMetadata

# ── Validation constants ──────────────────────────────────────────────────────

# A Python "set" of allowed file extensions (the part after the dot in a filename).
# Using a set (curly braces) instead of a list makes the "is it in here?" check
# very fast, even if we add many more extensions later.
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".doc", ".png", ".jpg", ".jpeg", ".txt"}

# Maximum allowed file size: 1 gigabyte, expressed in bytes.
# 1 GB = 1024 * 1024 * 1024 bytes
# We store this as a named constant so the magic number only appears once,
# making the code easier to read and change later.
MAX_FILE_SIZE_BYTES = 1024 * 1024 * 1024  # 1 GB in bytes

# ── Router setup ──────────────────────────────────────────────────────────────

# Create a router instance.
# All the endpoints we define in this file will be part of this router.
router = APIRouter()


# ── Upload endpoint ───────────────────────────────────────────────────────────

# Define a POST endpoint at the path "/upload" and specify the response model.
@router.post("/upload", response_model=DocumentMetadata)
# Define an async function named upload_file to handle the request.
async def upload_file(
    # Accept an uploaded file from the request, defaulting to None if missing.
    file: UploadFile = File(default=None)
):
    # Check if no file object was provided or if it lacks a filename.
    if not file or not file.filename:
        # Stop execution and raise an HTTP error response.
        raise HTTPException(
            # Use status code 400 for a bad request (missing data).
            status_code=400,
            # Set the exact error message required for a missing file.
            detail="No file was uploaded"
        )

    # Get the original filename from the uploaded file object and sanitize it
    # to prevent path traversal attacks (e.g., ../../../etc/passwd)
    safe_filename = os.path.basename(file.filename) or "file"
    
    # Find the position of the last period in the sanitized filename to locate the extension.
    dot_index = safe_filename.rfind(".")
    # Extract the extension in lowercase if a period exists, otherwise use an empty string.
    extension = safe_filename[dot_index:].lower() if dot_index != -1 else ""

    # Check if the extracted extension is not in our set of allowed extensions.
    if extension not in ALLOWED_EXTENSIONS:
        # Stop execution and raise an HTTP error response.
        raise HTTPException(
            # Use status code 415 for an unsupported media type.
            status_code=415,
            # Set the exact error message required for an unsupported file type.
            detail="File type not supported. Allowed: pdf, docx, doc, png, jpg, jpeg, txt"
        )

    # Start a block to catch potential errors during the file save process.
    try:
        # Call the external service function to save the file and await its result.
        metadata = await save_upload_file(
            # Pass the original file object.
            file=file,
            # Pass the sanitized filename to prevent traversal downstream.
            safe_filename=safe_filename,
            # Pass the extracted file extension.
            extension=extension,
            # Pass max size for streaming validation
            max_size=MAX_FILE_SIZE_BYTES,
        )
    # Catch HTTP exceptions (e.g. 413 payload too large) from the service layer so they bubble up
    except HTTPException:
        raise
    # Catch any general exceptions that occur during the try block.
    except Exception:
        # Stop execution and raise an HTTP error response.
        raise HTTPException(
            # Use status code 500 for an internal server error.
            status_code=500,
            # Set the exact error message required for a save failure.
            detail="Failed to save file. Please try again."
        )

    # Return the resulting metadata, which FastAPI will convert to JSON format.
    return metadata

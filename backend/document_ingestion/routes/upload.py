# =============================================================================
# routes/upload.py — Handles File Upload Requests
# =============================================================================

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

# Maximum allowed file size: 10 megabytes, expressed in bytes.
# 1 MB = 1,048,576 bytes  →  10 MB = 10,485,760 bytes
# We store this as a named constant so the magic number only appears once,
# making the code easier to read and change later.
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB in bytes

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

    # Get the original filename from the uploaded file object.
    filename = file.filename
    # Find the position of the last period in the filename to locate the extension.
    dot_index = filename.rfind(".")
    # Extract the extension in lowercase if a period exists, otherwise use an empty string.
    extension = filename[dot_index:].lower() if dot_index != -1 else ""

    # Check if the extracted extension is not in our set of allowed extensions.
    if extension not in ALLOWED_EXTENSIONS:
        # Stop execution and raise an HTTP error response.
        raise HTTPException(
            # Use status code 415 for an unsupported media type.
            status_code=415,
            # Set the exact error message required for an unsupported file type.
            detail="File type not supported. Allowed: pdf, docx, doc, png, jpg, jpeg, txt"
        )

    # Asynchronously read the entire contents of the uploaded file into memory.
    contents = await file.read()
    # Calculate the size of the file contents in bytes.
    file_size = len(contents)

    # Check if the calculated file size is greater than the maximum allowed size.
    if file_size > MAX_FILE_SIZE_BYTES:
        # Stop execution and raise an HTTP error response.
        raise HTTPException(
            # Use status code 413 for a payload that is too large.
            status_code=413,
            # Set the exact error message required for exceeding the size limit.
            detail="File exceeds 10MB size limit"
        )

    # Start a block to catch potential errors during the file save process.
    try:
        # Call the external service function to save the file and await its result.
        metadata = await save_upload_file(
            # Pass the original file object.
            file=file,
            # Pass the file contents we read into memory.
            contents=contents,
            # Pass the calculated size of the file.
            file_size=file_size,
            # Pass the extracted file extension.
            extension=extension,
        )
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

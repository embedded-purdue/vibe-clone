# Document Ingestion API

This is the Document Ingestion service for our calendar app. It provides a FastAPI backend responsible for receiving, validating, and saving files uploaded by users before they are sent to the parser.

## Setup & Installation

To install the necessary dependencies, run the following command in your terminal from the directory containing `requirements.txt`:

```bash
pip install -r requirements.txt
```

## Running the Server

To start the API server locally, run:

```bash
uvicorn main:app --reload
```

The server will start on `http://127.0.0.1:8000`.

## API Documentation

FastAPI automatically generates interactive API documentation. Once the server is running, you can view it at:
- Swagger UI: `http://127.0.0.1:8000/docs`

### `POST /api/upload`

This is the primary endpoint for uploading documents. 

**What it accepts:**
A `multipart/form-data` request containing a single `file` field.

**Supported file types:** `.pdf`, `.docx`, `.doc`, `.png`, `.jpg`, `.jpeg`, `.txt`  
**Size limit:** 10 MB per file.

**Example Request (cURL):**
```bash
curl -X POST "http://127.0.0.1:8000/api/upload" \
  -H "accept: application/json" \
  -H "Content-Type: multipart/form-data" \
  -F "file=@/path/to/your/document.pdf"
```

**What it returns:**
On success, it returns a `200 OK` with a JSON object containing the metadata of the saved document.

**Example Response:**
```json
{
  "document_id": "3f2a7c1d-4e8b-4f9a-b3c2-1a2b3c4d5e6f",
  "filename": "document.pdf",
  "file_type": ".pdf",
  "size_bytes": 1048576,
  "storage_path": "uploads/3f2a7c1d_document.pdf",
  "uploaded_at": "2026-09-13T20:19:37.000000+00:00",
  "status": "uploaded"
}
```

## JSON Output Format

The response JSON includes the following fields, which the parser service will need to consume:

- `document_id`: A unique UUID string assigned to the document.
- `filename`: The original name of the uploaded file.
- `file_type`: The extension of the file (e.g., `.pdf`, `.png`).
- `size_bytes`: The size of the file in bytes.
- `storage_path`: The relative path on disk where the file was saved.
- `uploaded_at`: ISO 8601 timestamp of when the upload occurred.
- `status`: The current status of the file, typically `"uploaded"`.


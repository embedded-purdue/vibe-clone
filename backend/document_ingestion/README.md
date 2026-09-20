# Document Ingestion API

This service is the FastAPI backend responsible for handling the initial ingestion of documents for the calendar application. It receives file uploads, stores them securely, and returns structured metadata that downstream services (like the document parser) can use to process the files.

## Installation

1. Make sure you have Python installed.
2. (Optional but recommended) Create and activate a virtual environment.
3. Install the required dependencies:

```bash
pip install -r requirements.txt
```

## Running the Server

Start the FastAPI server using `uvicorn`. Assuming your FastAPI instance is named `app` inside `main.py`:

```bash
uvicorn main:app --reload
```

The server will typically start on `http://127.0.0.1:8000`. You can view the interactive Swagger API docs at `http://127.0.0.1:8000/docs`.

---

## API Endpoints

### `POST /upload`

Uploads a document to the ingestion service.

#### Request
- **Method:** `POST`
- **Content-Type:** `multipart/form-data`
- **Body:** Needs a form field named `file` containing the file to be uploaded.

#### Supported File Types & Size Limits
- **Allowed Extensions/Types:** PDF, DOCX, TXT, PNG, JPEG (adjust as needed based on main.py configuration)
- **Maximum File Size:** Typically limited to a reasonable size for documents (e.g., 10MB - 50MB, check configuration).

#### Example Request (cURL)
```bash
curl -X 'POST' \
  'http://127.0.0.1:8000/upload' \
  -H 'accept: application/json' \
  -H 'Content-Type: multipart/form-data' \
  -F 'file=@/path/to/your/document.pdf'
```

#### Response
The endpoint returns a JSON object containing the metadata for the uploaded document. This metadata can be saved to the database and passed to the parsing service.

**Example Response:**
```json
{
  "document_id": "123e4567-e89b-12d3-a456-426614174000",
  "filename": "syllabus_fall2026.pdf",
  "file_type": "application/pdf",
  "size_bytes": 2048576,
  "storage_path": "/var/data/uploads/123e4567-e89b-12d3-a456-426614174000.pdf",
  "uploaded_at": "2026-09-13T20:37:23.000Z",
  "status": "pending_parsing"
}
```

### JSON Response Fields

*   **`document_id`**: A unique identifier (UUID) generated for the document.
*   **`filename`**: The original name of the uploaded file.
*   **`file_type`**: The MIME type of the file (e.g., `application/pdf`).
*   **`size_bytes`**: The size of the file in bytes.
*   **`storage_path`**: The absolute or relative path where the file is stored on disk/cloud. The parser service will use this path to locate and read the file.
*   **`uploaded_at`**: ISO 8601 timestamp of when the file was ingested.
*   **`status`**: The current processing status of the document (e.g., `pending_parsing`, `uploaded`).


## Testing

To run the automated tests for the API endpoints (including file upload edge cases), first ensure that you have installed the testing dependencies listed in `requirements.txt`:

```bash
pip install -r requirements.txt
```

Then, execute `pytest`:

```bash
pytest test_upload.py -v
```

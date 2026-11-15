# Calendar backend — Person 4

Runnable backend API, pipeline orchestration, authentication, persistence, error handling, logging, and automated tests. No frontend. Python 3.11+; the core API and tests use the standard library.

The workspace contained no existing team code. Therefore the integration uses explicit replaceable contracts, with deterministic demo adapters for a working text-document flow. Actual Person 1–3 modules, OCR, and AI services are **not connected yet**.

## Run

From this directory, in PowerShell with Python installed:

```powershell
$token = python -c "import secrets; print(secrets.token_urlsafe(32))"
$env:CALENDAR_API_TOKENS = @{ $token = 'student-1' } | ConvertTo-Json -Compress
python -m calendar_api
```

Keep that terminal open. From another terminal, use the generated token as `$token`:

```powershell
curl.exe http://127.0.0.1:8000/health
curl.exe -X POST http://127.0.0.1:8000/api/documents/analyze -H "Authorization: Bearer $token" -F "file=@examples/syllabus.txt;type=text/plain" -F "timezone=UTC"
curl.exe http://127.0.0.1:8000/api/documents/DOCUMENT_ID -H "Authorization: Bearer $token"
```

`CALENDAR_DB` optionally sets the SQLite file path; the default is `calendar.sqlite3` in the working directory. `PORT` defaults to 8000. The server binds to localhost. Authentication configuration is required; no default credentials are shipped. Tokens map to stable user IDs, so rotating a token while retaining its user ID preserves access.

For non-UTC IANA zones, the operating system must provide timezone data, or install the `tzdata` package (`python -m pip install tzdata`). UTC is the default. Event date/time values are local wall times in the response timezone; they are not converted to UTC. Missing dates/times remain null.

## Endpoints

| Method | Endpoint | Behavior |
| --- | --- | --- |
| GET | `/health` | Unauthenticated process liveness |
| POST | `/api/documents/analyze` | Upload, parse, extract, organize, validate, persist, return events |
| GET | `/api/documents/{document_id}` | Retrieve the authenticated user's saved result |

Analyze accepts `multipart/form-data` with exactly one `file` field and optional `timezone`. Total request limit: 5 MiB, including multipart overhead. A Content-Length header is required. The built-in parser supports UTF-8 `text/plain` and `text/markdown`. It deliberately returns 415 for PDFs/images until an appropriate parser is injected. No uploaded filenames are used as filesystem paths, and raw uploads are not retained.

The sample syllabus returns:

```json
{
  "document_id": "<generated UUID>",
  "timezone": "UTC",
  "events": [
    {"title": "Homework 3", "type": "assignment", "date": "2026-09-18", "time": "23:59", "location": "Brightspace", "importance": "normal"},
    {"title": "Midterm exam", "type": "exam", "date": "2026-10-12", "time": "09:00", "location": "Science Hall 204", "importance": "high"},
    {"title": "Bring a calculator", "type": "reminder", "date": null, "time": null, "location": null, "importance": "normal"}
  ]
}
```

Repeating identical file bytes, filename, media type, and timezone under the same user returns the existing document ID without rerunning the pipeline. Concurrent identical requests can run the pipeline twice, but a database uniqueness constraint ensures only one saved result. Different users have separate records. Deduplication merges matching title/type/date/time/location within a document, retaining the highest importance. It does not merge across documents.

The demo reader recognizes explicit `YYYY-MM-DD`, optional `HH:MM`, and a location following ` @ `. Titles precede dates. Undated reminders start with `Reminder:`. It ignores other undated lines; an empty events list is a valid result. This is a fixture/demo convention, not general syllabus understanding.

## Person 1 → Person 2 → Person 3 integration

Contracts are defined in `calendar_api/pipeline.py`:

| Owner | Method | Input | Output |
| --- | --- | --- | --- |
| Person 1: document/OCR parser | `parse(document)` | `Document(filename, content_type, content: bytes)` | Nonempty text string |
| Person 2: DocuReader AI | `extract(text)` | Parsed text | `list[Event]` |
| Person 3: categorization/organization | `organize(events)` | Validated `list[Event]` | Validated `list[Event]` |

Wrap existing team functions in classes exposing those methods, then construct:

```python
from calendar_api.app import Application
from calendar_api.pipeline import Pipeline
from calendar_api.storage import Repository

# person1_parser, person2_reader, person3_organizer are your adapter instances.
pipeline = Pipeline(person1_parser, person2_reader, person3_organizer)
app = Application(Repository("calendar.sqlite3"), tokens, pipeline=pipeline)
```

`app` is a WSGI callable. Use it with a WSGI server, or replace the construction in `calendar_api/__main__.py` for local development. Convert AI/provider JSON to `Event` objects inside the reader adapter; invalid outputs are rejected before persistence. Allowed types: assignment, exam, meeting, reminder, other. Importance: low, normal, high. Calendar dates must be valid ISO dates; times must be valid 24-hour `HH:MM` and require a date. Location is optional.

Adapters may raise `ApiError` with a safe client-facing message for expected user errors. A `TimeoutError` becomes 504; unexpected adapter exceptions and invalid output become 502. Each adapter must configure timeouts on external requests. The synchronous orchestrator does not forcibly terminate hung code and does not retry billable AI requests automatically. For timezone-aware extraction, extend the reader contract to accept processing context with the timezone; the current reader receives text only.

## Errors and logging

Every API response includes `X-Request-ID`; errors include the same value:

```json
{"error":{"code":"pipeline_failed","message":"A document processing stage failed or returned invalid output.","request_id":"<UUID>"}}
```

| Status | Meaning |
| --- | --- |
| 400 | Invalid multipart fields, empty request, truncated upload |
| 401 | Missing/invalid token |
| 404 | Missing document, another user's document, or unknown route |
| 405 | Wrong HTTP method; includes Allow header |
| 411 | Missing/invalid Content-Length |
| 413 | Upload exceeds request limit |
| 415 | Unsupported request/document format |
| 422 | Invalid document encoding, content, date, time, or timezone |
| 502 | Pipeline failure or invalid stage output |
| 504 | Adapter reports timeout |
| 500 | Unexpected API/storage failure |

JSON logs contain request ID, status, and duration. They omit credentials, document contents, filenames, URLs, and exception messages. Failed pipelines never persist partial results. SQLite reads are scoped by user ID; inserts are parameterized and atomic. Raw documents are held in memory only during processing.

## Tests

```powershell
python -m unittest discover -s tests -v
```

26 tests passed on the bundled Python runtime. Coverage includes pipeline stage ordering, every stage's failure/timeout mapping, output validation, event deduplication, persistence across app restart, upload idempotency, user isolation, authentication, multipart errors, size limits, input validation, sanitized logs/errors, and a real localhost HTTP end-to-end upload/retrieval of `examples/syllabus.txt`. The E2E test uses the real parser, demo reader, organizer, SQLite repository, and HTTP server. It does not validate a live AI/OCR provider.

## Remaining product integration

Connect actual parser/AI/organizer implementations to enable PDFs, photos, and natural-language syllabi. Calendar subscriptions, ICS/ZIP imports, Gmail/LMS connectors, notification delivery, recurring tasks, and frontend work are outside this Person 4 package. No external services are contacted.

The bundled server is for local development. A public deployment needs a production WSGI server behind HTTPS, request/read deadlines, rate limits, and a real user authentication provider. Do not embed shared API tokens in browser code. Protect the SQLite file as student data. For long OCR/AI jobs, use a worker queue and asynchronous job endpoints before deploying; this API intentionally processes requests synchronously.

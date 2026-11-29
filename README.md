# Vibe Clone & DocuReader System

This repository contains the **Vibe Clone** application, integrating a modern React frontend with the **DocuReader AI Calendar & Study Assistant** backend.

---

## Repository Structure

```
vibe-clone/
├── app/                    # Person 4: FastAPI Backend & Services
│   ├── api/v1/             # REST Endpoints (documents, pipeline, events, reminders)
│   ├── core/               # Middleware, config, logging, exceptions
│   ├── models/             # Pydantic data schemas & contracts
│   ├── services/           # Ingestion, Extraction, AI Agent, Pipeline Coordinator, Calendar
│   ├── storage/            # Document & Event store
│   └── main.py             # FastAPI entrypoint
├── tests/                  # Person 4: Pytest test suite (unit, integration, e2e)
├── pipeline/               # Standalone server-side text extraction (pdfplumber, Tesseract, python-docx); not yet wired into app/
├── src/                    # Frontend: React + TypeScript + Vite UI
├── index.html              # Frontend entrypoint
├── vite.config.ts          # Vite configuration
├── package.json            # Frontend dependencies
├── pyproject.toml          # Python backend configuration
├── requirements.txt        # Python backend dependencies
└── README.md
```

---

## DocuReader Backend & Pipeline Integration (Person 4)

Built by **Person 4** to coordinate the work of the 4-person team:
- **Person 1**: Document Ingestion (`IIngestionService`)
- **Person 2**: Document Extraction (`IExtractionService`)
- **Person 3**: DocuReader AI Agent (`IAiAgentService`)
- **Person 4**: Backend API, Pipeline Orchestrator, Storage, Deduplication, ICS Export & Automated Tests

### Architecture Overview

```
                          ┌───────────────────────┐
                          │   Client / Frontend   │
                          └──────────┬────────────┘
                                     │ HTTP (REST)
                                     ▼
                ┌─────────────────────────────────────────┐
                │      FastAPI Backend (Person 4)         │
                │  - Auth & Correlation Middleware        │
                │  - Global Exception Handlers            │
                │  - OpenAPI Interactive Docs (/docs)     │
                └────────────────────┬────────────────────┘
                                     │
                     ┌───────────────┴───────────────┐
                     ▼                               ▼
       ┌───────────────────────────┐   ┌───────────────────────────┐
       │   Pipeline Coordinator    │   │      Calendar Service     │
       │  - Step 1: Ingestion      │   │  - Deduplication & Merge  │
       │  - Step 2: Extraction     │   │  - Importance Weighting   │
       │  - Step 3: AI Analysis    │   │  - RFC 5545 .ics Export  │
       │  - Step 4: Persistence    │   │  - Notification Density   │
       └─────────────┬─────────────┘   └───────────────────────────┘
                     │
     ┌───────────────┼───────────────┐
     ▼               ▼               ▼
┌───────────┐  ┌───────────┐  ┌───────────┐
│ Person 1  │  │ Person 2  │  │ Person 3  │
│ Ingestion │  │ Extraction│  │ AI Agent  │
│  Service  │  │  Service  │  │  Service  │
└───────────┘  └───────────┘  └───────────┘
```

---

## How Team Members Plug Their Code In

All components implement clean abstract interfaces defined in `app/services/interfaces.py`.

### Person 1 — Document Ingestion
Edit `app/services/ingestion.py`:
- Implement `IIngestionService`:
  ```python
  async def validate_file(self, filename: str, file_size: int, content_type: Optional[str] = None) -> bool
  async def ingest_file(self, filename: str, content: bytes, content_type: Optional[str] = None) -> DocumentMetadata
  ```
- Output returned: `DocumentMetadata` (`document_id`, `filename`, `file_type`, `file_path`, `status`).

### Person 2 — Document Parsing & Extraction
Edit `app/services/extraction.py`:
- Implement `IExtractionService`:
  ```python
  async def extract_text(self, metadata: DocumentMetadata) -> ExtractionResult
  ```
- Plug in your PDF, DOCX, or OCR engine (e.g. `pypdf`, `pdfplumber`, `python-docx`, `pytesseract`).
- Output returned: `ExtractionResult` (`full_text`, `sections`, `page_count`, `has_tables`).

### Person 3 — DocuReader AI Agent
Edit `app/services/ai_agent.py`:
- Implement `IAiAgentService`:
  ```python
  async def analyze_document(self, extraction: ExtractionResult) -> AiAnalysisResult
  ```
- Connect your LLM prompt and structured schema.
- Output returned: `AiAnalysisResult` (`course: CourseInfo`, `events: List[CalendarEvent]`, `reminders: List[NonTimeSpecificReminder]`).

---

## API Endpoints

### Direct Prompt Aliases
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/documents` | Ingest document (Person 1) |
| `POST` | `/api/documents/analyze` | Full pipeline: Ingest $\rightarrow$ Extract $\rightarrow$ AI $\rightarrow$ Calendar (Person 4) |

### Structured API Endpoints (`/api/v1/...`)
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/documents/upload` | Upload & validate file (Person 1) |
| `GET`  | `/api/v1/documents` | List all uploaded documents |
| `GET`  | `/api/v1/documents/{id}` | Get document metadata & status |
| `POST` | `/api/v1/documents/{id}/extract` | Trigger document extraction (Person 2) |
| `GET`  | `/api/v1/documents/{id}/extract` | Get extracted text & sections |
| `POST` | `/api/v1/documents/{id}/analyze` | Trigger AI event extraction (Person 3) |
| `GET`  | `/api/v1/documents/{id}/events` | Get events from a document |
| `POST` | `/api/v1/pipeline/process` | One-shot end-to-end processing |
| `GET`  | `/api/v1/pipeline/{id}/status` | Check pipeline stage & timing metrics |
| `GET`  | `/api/v1/events` | Filter calendar events by course, type, date |
| `POST` | `/api/v1/events` | Add manual calendar / to-do event |
| `PATCH`| `/api/v1/events/{id}/complete` | Toggle task completion |
| `POST` | `/api/v1/events/deduplicate` | Merge duplicates and filter notifications |
| `GET`  | `/api/v1/events/export/ics` | Export `.ics` file for Google/Apple Calendar |
| `GET`  | `/api/v1/reminders` | Non-time-specific syllabus policies & reminders |
| `GET`  | `/health` | Application health check |

---

## Running the Backend

### 1. Setup Virtual Environment
```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
```

### 2. Start the API Server
```powershell
.venv\Scripts\uvicorn app.main:app --reload --port 8000
```
Interactive OpenAPI Swagger documentation will be available at:
`http://localhost:8000/docs`

### 3. Run Automated Tests
```powershell
.venv\Scripts\pytest -v
```

---

## Running the Frontend (React + Vite)
```bash
npm install
npm run dev
```

### Importing a syllabus into the calendar
Run the backend (port 8000) and the frontend together, then click **Import syllabus** in the calendar sidebar.
The Vite dev server proxies `/api` to `http://localhost:8000`; set `VITE_API_BASE` to point elsewhere.
Dated items are pre-selected as calendar events; policies and items with unclear dates are listed as tasks and left unselected.
The built-in agent is rule-based and fills in default times, so check the review list before adding.
`npm test` runs the frontend mapping tests.

### Choosing an AI provider for syllabus import
Open **Settings → Syllabus import AI**. Options: Anthropic, OpenAI, Google Gemini, any OpenAI-compatible service, or a local server (Ollama / LM Studio). With none selected, the built-in rule-based extraction is used.
Calls go straight from the browser to the provider; the API key is kept in this browser's `localStorage` and is never sent to the backend. Plain-text files, PDFs (text layer, or OCR for scanned pages, up to 30) and PNG/JPG images are read entirely in the browser; the OCR engine and English language data are served from this site (copied into `public/ocr` by `npm run dev`/`build`), so nothing is fetched from a CDN. DOCX still goes to the backend (whose extraction is a placeholder). Calendar events and tasks are saved in this browser's `localStorage`.
For Ollama, allow this site with `OLLAMA_ORIGINS` (for example `OLLAMA_ORIGINS=http://localhost:5173 ollama serve`). Some providers block browser requests (CORS); use **Test connection** to check.
If the AI call fails, the importer falls back to the built-in extraction and says so.

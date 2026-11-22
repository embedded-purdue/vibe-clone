from contextlib import asynccontextmanager
from fastapi import FastAPI, File, UploadFile, status, Depends
from fastapi.middleware.cors import CORSMiddleware
from app.api.router import api_v1_router
from app.api.v1.documents import upload_document
from app.api.v1.pipeline import process_document_pipeline
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import logger, setup_logging
from app.core.middleware import CorrelationAndTimingMiddleware
from app.models.document import DocumentUploadResponse
from app.models.pipeline import PipelineProcessResponse
from app.services.pipeline_coordinator import PipelineCoordinator, get_pipeline_coordinator
from app.storage.document_store import DocumentStore, get_document_store

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application startup and shutdown hooks."""
    setup_logging(debug=settings.DEBUG)
    logger.info(f"Starting {settings.APP_NAME} v{settings.APP_VERSION} [{settings.APP_ENV}]")
    settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    yield
    logger.info(f"Shutting down {settings.APP_NAME}")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "DocuReader Backend API for intelligent syllabus ingestion, document extraction, "
        "AI calendar event scheduling, and study task coordination."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Exception handlers
register_exception_handlers(app)

# Custom Middlewares
app.add_middleware(CorrelationAndTimingMiddleware)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include v1 Router under /api
app.include_router(api_v1_router, prefix="/api")


# Health check endpoints
@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
@app.get("/api/v1/health", tags=["Health"])
async def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "env": settings.APP_ENV,
    }


# Direct aliases matching the project prompt specification
@app.post(
    "/documents",
    response_model=DocumentUploadResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Prompt Alias Endpoints"],
    summary="Prompt Alias: POST /documents (Upload)",
)
async def documents_upload_alias(
    file: UploadFile = File(...),
    coordinator: PipelineCoordinator = Depends(get_pipeline_coordinator),
    store: DocumentStore = Depends(get_document_store),
):
    """Direct alias matching the prompt's `POST /documents` endpoint."""
    return await upload_document(file=file, coordinator=coordinator, store=store)


@app.post(
    "/api/documents/analyze",
    response_model=PipelineProcessResponse,
    tags=["Prompt Alias Endpoints"],
    summary="Prompt Alias: POST /api/documents/analyze (Full Pipeline)",
)
async def analyze_pipeline_alias(
    file: UploadFile = File(...),
    coordinator: PipelineCoordinator = Depends(get_pipeline_coordinator),
):
    """Direct alias matching the prompt's `POST /api/documents/analyze` endpoint."""
    return await process_document_pipeline(file=file, coordinator=coordinator)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, reload=settings.DEBUG)

from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from app.core.exceptions import DocumentNotFoundError
from app.core.security import verify_api_key
from app.models.document import (
    DocumentMetadata,
    DocumentUploadResponse,
    ExtractionResponse,
    ExtractionResult,
)
from app.models.event import AiAnalysisResult, CalendarEvent
from app.services.ingestion import DefaultIngestionService
from app.services.interfaces import IIngestionService
from app.services.pipeline_coordinator import PipelineCoordinator, get_pipeline_coordinator
from app.storage.document_store import DocumentStore, get_document_store

router = APIRouter(prefix="/documents", tags=["Documents"])


@router.post(
    "/upload",
    response_model=DocumentUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload & Ingest Document (Person 1)",
    description="Accepts a PDF, DOCX, TXT, or Image file. Validates, stores, and assigns a document ID.",
    dependencies=[Depends(verify_api_key)],
)
async def upload_document(
    file: UploadFile = File(...),
    coordinator: PipelineCoordinator = Depends(get_pipeline_coordinator),
    store: DocumentStore = Depends(get_document_store),
):
    content = await file.read()
    metadata = await coordinator.ingestion.ingest_file(
        filename=file.filename or "uploaded_document",
        content=content,
        content_type=file.content_type,
    )
    store.save_document(metadata)

    return DocumentUploadResponse(
        document_id=metadata.document_id,
        filename=metadata.filename,
        file_type=metadata.file_type,
        file_path=metadata.file_path,
        file_size_bytes=metadata.file_size_bytes,
        status=metadata.status,
        uploaded_at=metadata.uploaded_at,
    )


@router.get(
    "",
    response_model=List[DocumentMetadata],
    summary="List all uploaded documents",
    dependencies=[Depends(verify_api_key)],
)
async def list_documents(store: DocumentStore = Depends(get_document_store)):
    return store.list_documents()


@router.get(
    "/{document_id}",
    response_model=DocumentMetadata,
    summary="Get document metadata & status",
    dependencies=[Depends(verify_api_key)],
)
async def get_document(
    document_id: str,
    store: DocumentStore = Depends(get_document_store),
):
    doc = store.get_document(document_id)
    if not doc:
        raise DocumentNotFoundError(document_id)
    return doc


@router.post(
    "/{document_id}/extract",
    response_model=ExtractionResponse,
    summary="Extract clean text & structure (Person 2)",
    dependencies=[Depends(verify_api_key)],
)
async def extract_document_text(
    document_id: str,
    coordinator: PipelineCoordinator = Depends(get_pipeline_coordinator),
):
    result = await coordinator.process_document_step_extraction(document_id)
    sample = result.full_text[:200] + ("..." if len(result.full_text) > 200 else "")
    return ExtractionResponse(
        document_id=result.document_id,
        status=DocumentStore().get_document(document_id).status if DocumentStore().get_document(document_id) else "extracted",
        char_count=result.char_count,
        page_count=result.page_count,
        sample_text=sample,
        sections_count=len(result.sections),
    )


@router.get(
    "/{document_id}/extract",
    response_model=ExtractionResult,
    summary="Get full extracted text and sections",
    dependencies=[Depends(verify_api_key)],
)
async def get_document_extraction(
    document_id: str,
    store: DocumentStore = Depends(get_document_store),
):
    extraction = store.get_extraction(document_id)
    if not extraction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No extraction found for document {document_id}. Run POST /documents/{document_id}/extract first.",
        )
    return extraction


@router.post(
    "/{document_id}/analyze",
    response_model=AiAnalysisResult,
    summary="Analyze document for calendar events (Person 3)",
    dependencies=[Depends(verify_api_key)],
)
async def analyze_document(
    document_id: str,
    coordinator: PipelineCoordinator = Depends(get_pipeline_coordinator),
):
    return await coordinator.process_document_step_ai(document_id)


@router.get(
    "/{document_id}/events",
    response_model=List[CalendarEvent],
    summary="Get events for a specific document",
    dependencies=[Depends(verify_api_key)],
)
async def get_document_events(
    document_id: str,
    store: DocumentStore = Depends(get_document_store),
):
    doc = store.get_document(document_id)
    if not doc:
        raise DocumentNotFoundError(document_id)
    return store.list_events(document_id=document_id)

from fastapi import APIRouter, Depends, File, UploadFile, status
from app.core.exceptions import DocumentNotFoundError
from app.core.security import verify_api_key
from app.models.document import DocumentStatus
from app.models.pipeline import PipelineProcessResponse
from app.services.pipeline_coordinator import PipelineCoordinator, get_pipeline_coordinator
from app.storage.document_store import DocumentStore, get_document_store

router = APIRouter(prefix="/pipeline", tags=["Pipeline"])


@router.post(
    "/process",
    response_model=PipelineProcessResponse,
    status_code=status.HTTP_200_OK,
    summary="One-Shot Pipeline: Ingest -> Extract -> AI Analyze -> Calendar Store",
    description="Upload a syllabus or academic document (PDF, DOCX, TXT, image) to immediately extract calendar events, deadlines, and policies.",
    dependencies=[Depends(verify_api_key)],
)
async def process_document_pipeline(
    file: UploadFile = File(...),
    coordinator: PipelineCoordinator = Depends(get_pipeline_coordinator),
):
    content = await file.read()
    return await coordinator.run_full_pipeline(
        filename=file.filename or "uploaded_syllabus.pdf",
        content=content,
        content_type=file.content_type,
    )


@router.get(
    "/{document_id}/status",
    summary="Get pipeline status for a document",
    dependencies=[Depends(verify_api_key)],
)
async def get_pipeline_status(
    document_id: str,
    store: DocumentStore = Depends(get_document_store),
):
    doc = store.get_document(document_id)
    if not doc:
        raise DocumentNotFoundError(document_id)

    extraction = store.get_extraction(document_id)
    events = store.list_events(document_id=document_id)
    reminders = store.list_reminders(document_id=document_id)

    return {
        "document_id": doc.document_id,
        "filename": doc.filename,
        "status": doc.status,
        "is_extracted": extraction is not None,
        "char_count": extraction.char_count if extraction else 0,
        "events_count": len(events),
        "reminders_count": len(reminders),
        "error_message": doc.error_message,
        "uploaded_at": doc.uploaded_at,
    }

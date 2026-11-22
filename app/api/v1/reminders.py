from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from app.core.security import verify_api_key
from app.models.event import NonTimeSpecificReminder
from app.storage.document_store import DocumentStore, get_document_store

router = APIRouter(prefix="/reminders", tags=["Non-Time-Specific Reminders"])


@router.get(
    "",
    response_model=List[NonTimeSpecificReminder],
    summary="List non-time-specific syllabus reminders",
    description="Returns grading policies, late penalty rules, academic integrity criteria, and study tips extracted from syllabi.",
    dependencies=[Depends(verify_api_key)],
)
async def list_reminders(
    document_id: Optional[str] = Query(None, description="Filter by document ID"),
    category: Optional[str] = Query(None, description="Filter by category (policy, grading, resource)"),
    store: DocumentStore = Depends(get_document_store),
):
    return store.list_reminders(document_id=document_id, category=category)

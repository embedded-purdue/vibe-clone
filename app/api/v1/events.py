from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from app.core.security import verify_api_key
from app.models.event import (
    CalendarEvent,
    EventDeduplicationRequest,
    EventDeduplicationResponse,
    EventType,
)
from app.services.calendar_service import CalendarService, get_calendar_service
from app.storage.document_store import DocumentStore, get_document_store

router = APIRouter(prefix="/events", tags=["Calendar Events & To-Do"])


@router.get(
    "",
    response_model=List[CalendarEvent],
    summary="List and filter calendar/study events",
    dependencies=[Depends(verify_api_key)],
)
async def list_events(
    document_id: Optional[str] = Query(None, description="Filter by source document ID"),
    course: Optional[str] = Query(None, description="Filter by course (e.g. 'CS 18000')"),
    event_type: Optional[EventType] = Query(None, description="Filter by event type"),
    start_date: Optional[str] = Query(None, description="Filter from ISO date (YYYY-MM-DD)"),
    end_date: Optional[str] = Query(None, description="Filter up to ISO date (YYYY-MM-DD)"),
    store: DocumentStore = Depends(get_document_store),
):
    type_str = event_type.value if event_type else None
    return store.list_events(
        document_id=document_id,
        course=course,
        event_type=type_str,
        start_date=start_date,
        end_date=end_date,
    )


@router.post(
    "",
    response_model=CalendarEvent,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new calendar or to-do event manually",
    dependencies=[Depends(verify_api_key)],
)
async def create_event(
    event: CalendarEvent,
    store: DocumentStore = Depends(get_document_store),
):
    store.save_events([event])
    return event


@router.patch(
    "/{event_id}/complete",
    response_model=CalendarEvent,
    summary="Toggle task completed state for To-Do list",
    dependencies=[Depends(verify_api_key)],
)
async def complete_event(
    event_id: str,
    completed: bool = Query(True),
    store: DocumentStore = Depends(get_document_store),
):
    event = store.get_event(event_id)
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Event '{event_id}' not found")

    event.is_completed = completed
    store.save_events([event])
    return event


@router.post(
    "/deduplicate",
    response_model=EventDeduplicationResponse,
    summary="Merge duplicate events and disregard redundant notifications",
    dependencies=[Depends(verify_api_key)],
)
async def deduplicate_events(
    request: Optional[EventDeduplicationRequest] = None,
    calendar: CalendarService = Depends(get_calendar_service),
):
    doc_ids = request.document_ids if request else None
    thresh = request.similarity_threshold if request else 0.85
    return calendar.deduplicate_events(document_ids=doc_ids, similarity_threshold=thresh)


@router.get(
    "/export/ics",
    summary="Export calendar events to RFC 5545 iCalendar (.ics) format",
    description="Subscribe or import into Google Calendar, Apple Calendar, Brightspace, or Outlook.",
    responses={
        200: {
            "content": {"text/calendar": {}},
            "description": "Returns raw iCalendar (.ics) file.",
        }
    },
    dependencies=[Depends(verify_api_key)],
)
async def export_ics_calendar(
    document_id: Optional[str] = Query(None),
    course: Optional[str] = Query(None),
    event_type: Optional[EventType] = Query(None),
    calendar: CalendarService = Depends(get_calendar_service),
):
    type_str = event_type.value if event_type else None
    ics_content = calendar.generate_ics(
        document_id=document_id,
        course=course,
        event_type=type_str,
    )
    filename = f"docureader_{course or 'calendar'}.ics"
    return Response(
        content=ics_content,
        media_type="text/calendar",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

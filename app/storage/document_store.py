"""In-memory store for documents, extractions, courses, events and reminders.

This module was referenced by the rest of `app/` but never committed (a `storage/`
rule in .gitignore matched `app/storage/`). It is rebuilt here from how it is used:
a process-wide singleton, so `DocumentStore()` and `get_document_store()` share state.
Data is lost on restart; swap in a database behind the same methods when needed.
"""

from __future__ import annotations

from threading import RLock
from typing import Dict, List, Optional

from app.models.document import DocumentMetadata, ExtractionResult
from app.models.event import CalendarEvent, CourseInfo, NonTimeSpecificReminder


class DocumentStore:
    _instance: Optional["DocumentStore"] = None

    def __new__(cls) -> "DocumentStore":
        if cls._instance is None:
            instance = super().__new__(cls)
            instance._lock = RLock()
            instance._reset()
            cls._instance = instance
        return cls._instance

    def _reset(self) -> None:
        self._documents: Dict[str, DocumentMetadata] = {}
        self._extractions: Dict[str, ExtractionResult] = {}
        self._courses: Dict[str, CourseInfo] = {}
        self._events: Dict[str, CalendarEvent] = {}
        self._reminders: Dict[str, NonTimeSpecificReminder] = {}

    def clear(self) -> None:
        with self._lock:
            self._reset()

    # documents -------------------------------------------------------------
    def save_document(self, document: DocumentMetadata) -> None:
        with self._lock:
            self._documents[document.document_id] = document

    def get_document(self, document_id: str) -> Optional[DocumentMetadata]:
        with self._lock:
            return self._documents.get(document_id)

    def list_documents(self) -> List[DocumentMetadata]:
        with self._lock:
            return sorted(self._documents.values(), key=lambda d: d.uploaded_at, reverse=True)

    # extraction / course ---------------------------------------------------
    def save_extraction(self, extraction: ExtractionResult) -> None:
        with self._lock:
            self._extractions[extraction.document_id] = extraction

    def get_extraction(self, document_id: str) -> Optional[ExtractionResult]:
        with self._lock:
            return self._extractions.get(document_id)

    def save_course(self, document_id: str, course: CourseInfo) -> None:
        with self._lock:
            self._courses[document_id] = course

    def get_course(self, document_id: str) -> Optional[CourseInfo]:
        with self._lock:
            return self._courses.get(document_id)

    # events ----------------------------------------------------------------
    def save_events(self, events: List[CalendarEvent]) -> None:
        with self._lock:
            for event in events:
                self._events[event.id] = event

    def overwrite_events(self, events: List[CalendarEvent]) -> None:
        """Replace the whole event set (used after deduplication)."""
        with self._lock:
            self._events = {event.id: event for event in events}

    def get_event(self, event_id: str) -> Optional[CalendarEvent]:
        with self._lock:
            return self._events.get(event_id)

    def list_events(
        self,
        document_id: Optional[str] = None,
        course: Optional[str] = None,
        event_type: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> List[CalendarEvent]:
        with self._lock:
            events = list(self._events.values())
        if document_id is not None:
            events = [e for e in events if e.document_id == document_id]
        if course is not None:
            events = [e for e in events if (e.course or "").casefold() == course.casefold()]
        if event_type is not None:
            events = [e for e in events if e.type.value == event_type]
        # ISO dates compare correctly as strings; non-ISO dates are left out of range filters
        if start_date is not None:
            events = [e for e in events if e.date >= start_date]
        if end_date is not None:
            events = [e for e in events if e.date <= end_date]
        return sorted(events, key=lambda e: (e.date, e.time or "", e.title))

    # reminders -------------------------------------------------------------
    def save_reminders(self, reminders: List[NonTimeSpecificReminder]) -> None:
        with self._lock:
            for reminder in reminders:
                self._reminders[reminder.id] = reminder

    def list_reminders(
        self, document_id: Optional[str] = None, category: Optional[str] = None
    ) -> List[NonTimeSpecificReminder]:
        with self._lock:
            reminders = list(self._reminders.values())
        if document_id is not None:
            reminders = [r for r in reminders if r.document_id == document_id]
        if category is not None:
            reminders = [r for r in reminders if r.category == category]
        return reminders


def get_document_store() -> DocumentStore:
    return DocumentStore()

import uuid
from datetime import date as dt_date, time as dt_time, datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class EventType(str, Enum):
    ASSIGNMENT = "assignment"
    EXAM = "exam"
    QUIZ = "quiz"
    PROJECT = "project"
    READING = "reading"
    LECTURE = "lecture"
    OFFICE_HOURS = "office_hours"
    REMINDER = "reminder"
    OTHER = "other"


class EventWeight(str, Enum):
    LOW = "low"
    NORMAL = "normal"
    HIGH = "high"
    CRITICAL = "critical"


class NotificationRule(BaseModel):
    """Custom notification setting for an event."""
    advance_minutes: int = Field(default=1440, description="Notify X minutes before (e.g. 1440 = 24h)")
    channel: str = Field(default="push", description="Notification channel: push, email, app")
    enabled: bool = Field(default=True)


class CalendarEvent(BaseModel):
    """Structured calendar/study event extracted by Person 3 or manipulated by Person 4."""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), description="Unique event ID")
    document_id: Optional[str] = Field(default=None, description="Source document ID")
    title: str = Field(..., description="Name of the task/event (e.g. 'Homework 3')")
    type: EventType = Field(default=EventType.ASSIGNMENT, description="Category of event")
    date: str = Field(..., description="ISO date (YYYY-MM-DD) or string date")
    time: Optional[str] = Field(default=None, description="Time of event / deadline (e.g. '23:59', '14:30')")
    end_time: Optional[str] = Field(default=None, description="End time if applicable")
    location: Optional[str] = Field(default=None, description="Room, Zoom link, or submission portal")
    confidence: float = Field(default=1.0, ge=0.0, le=1.0, description="AI confidence score")
    course: Optional[str] = Field(default=None, description="Course identifier (e.g. 'CS 18000')")
    description: Optional[str] = Field(default=None, description="Detailed instructions, syllabus note")
    weight: EventWeight = Field(default=EventWeight.NORMAL, description="Importance weighting")
    notification_rules: List[NotificationRule] = Field(
        default_factory=lambda: [NotificationRule(advance_minutes=1440, channel="push")],
        description="Notification schedule",
    )
    tags: List[str] = Field(default_factory=list, description="Categorization tags")
    is_completed: bool = Field(default=False, description="To-do completion status")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class CourseInfo(BaseModel):
    """Course metadata detected from syllabus."""
    code: Optional[str] = Field(default=None, description="Course code (e.g. 'CS 18000')")
    title: Optional[str] = Field(default=None, description="Course name (e.g. 'Problem Solving in C')")
    instructor: Optional[str] = Field(default=None, description="Instructor / Professor name")
    term: Optional[str] = Field(default=None, description="Semester / Term (e.g. 'Fall 2026')")
    office_hours: Optional[str] = Field(default=None, description="Office hours schedule")
    location: Optional[str] = Field(default=None, description="Classroom / Lecture hall")


class NonTimeSpecificReminder(BaseModel):
    """Important syllabus information without a specific calendar deadline."""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    document_id: Optional[str] = None
    course: Optional[str] = None
    title: str = Field(..., description="Headline (e.g. 'Late Policy', 'Grading Scheme')")
    category: str = Field(default="policy", description="Category: policy, grading, resource, tip")
    content: str = Field(..., description="Detailed text or rule")
    importance: EventWeight = Field(default=EventWeight.HIGH)


class AiAnalysisResult(BaseModel):
    """Person 3's complete output contract."""
    document_id: str
    course: Optional[CourseInfo] = None
    events: List[CalendarEvent] = Field(default_factory=list)
    reminders: List[NonTimeSpecificReminder] = Field(default_factory=list)
    model_name: Optional[str] = "docureader-agent-v1"
    raw_response: Optional[str] = None
    analyzed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class EventDeduplicationRequest(BaseModel):
    """Request to deduplicate and merge events."""
    document_ids: Optional[List[str]] = Field(default=None, description="Filter by doc IDs or dedupe all")
    similarity_threshold: float = Field(default=0.85, ge=0.5, le=1.0)


class EventDeduplicationResponse(BaseModel):
    """Response detailing merged duplicates."""
    total_events_before: int
    total_events_after: int
    duplicates_removed_count: int
    merged_events: List[CalendarEvent]

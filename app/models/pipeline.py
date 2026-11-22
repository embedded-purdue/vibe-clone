from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field
from app.models.document import DocumentMetadata, DocumentStatus, ExtractionResult
from app.models.event import CalendarEvent, CourseInfo, NonTimeSpecificReminder


class PipelineStepName(str, Enum):
    INGESTION = "ingestion"
    EXTRACTION = "extraction"
    AI_ANALYSIS = "ai_analysis"
    PERSISTENCE = "persistence"


class StepStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    SKIPPED = "skipped"


class PipelineStepMetric(BaseModel):
    step: PipelineStepName
    status: StepStatus
    duration_sec: float = 0.0
    error: Optional[str] = None


class PipelineProcessResponse(BaseModel):
    """Unified response for full pipeline execution."""
    success: bool
    document_id: str
    status: DocumentStatus
    filename: str
    course: Optional[CourseInfo] = None
    events_count: int
    reminders_count: int
    events: List[CalendarEvent] = Field(default_factory=list)
    reminders: List[NonTimeSpecificReminder] = Field(default_factory=list)
    step_metrics: List[PipelineStepMetric] = Field(default_factory=list)
    total_duration_sec: float
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

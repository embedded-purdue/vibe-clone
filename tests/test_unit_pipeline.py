import pytest
from app.core.exceptions import FileValidationError, ExtractionFailedError
from app.models.document import DocumentMetadata, DocumentStatus, ExtractionResult
from app.models.event import AiAnalysisResult, CalendarEvent, CourseInfo, EventType
from app.services.interfaces import IAiAgentService, IExtractionService, IIngestionService
from app.services.pipeline_coordinator import PipelineCoordinator
from app.storage.document_store import DocumentStore


@pytest.mark.asyncio
async def test_pipeline_coordinator_success():
    coordinator = PipelineCoordinator()
    content = b"Course: CS 18000\nHomework 1: Due September 18, 2026\nMidterm 1: 2026-10-05"

    response = await coordinator.run_full_pipeline(
        filename="test_syllabus.txt",
        content=content,
        content_type="text/plain",
    )

    assert response.success is True
    assert response.document_id is not None
    assert response.status == DocumentStatus.COMPLETED
    assert response.course is not None
    assert "CS 18000" in response.course.code
    assert response.events_count >= 2
    assert len(response.step_metrics) == 4
    assert all(m.status.value == "completed" for m in response.step_metrics)


@pytest.mark.asyncio
async def test_pipeline_coordinator_invalid_extension():
    coordinator = PipelineCoordinator()
    content = b"malicious binary"

    with pytest.raises(FileValidationError) as exc_info:
        await coordinator.run_full_pipeline(
            filename="virus.exe",
            content=content,
        )

    assert "Unsupported file type" in str(exc_info.value)


@pytest.mark.asyncio
async def test_pipeline_coordinator_empty_file():
    coordinator = PipelineCoordinator()

    with pytest.raises(FileValidationError) as exc_info:
        await coordinator.run_full_pipeline(
            filename="empty.txt",
            content=b"",
        )

    assert "empty" in str(exc_info.value).lower()


@pytest.mark.asyncio
async def test_pipeline_coordinator_pluggable_services():
    """Verify that custom implementations from Persons 1, 2, and 3 plug cleanly into the coordinator."""

    # Person 1 mock
    class CustomIngestion(IIngestionService):
        async def validate_file(self, filename, file_size, content_type=None):
            return True

        async def ingest_file(self, filename, content, content_type=None):
            return DocumentMetadata(
                document_id="custom-p1-id",
                filename=filename,
                file_type="pdf",
                mime_type="application/pdf",
                file_size_bytes=len(content),
                file_path="mock_path",
                status=DocumentStatus.UPLOADED,
            )

    # Person 2 mock
    class CustomExtraction(IExtractionService):
        async def extract_text(self, metadata):
            return ExtractionResult(
                document_id=metadata.document_id,
                full_text="Course: CS 25100\nExam 1: 2026-10-10",
                char_count=35,
            )

    # Person 3 mock
    class CustomAiAgent(IAiAgentService):
        async def analyze_document(self, extraction):
            return AiAnalysisResult(
                document_id=extraction.document_id,
                course=CourseInfo(code="CS 25100", title="Data Structures"),
                events=[
                    CalendarEvent(
                        title="Exam 1",
                        type=EventType.EXAM,
                        date="2026-10-10",
                        course="CS 25100",
                    )
                ],
            )

    custom_store = DocumentStore()
    coordinator = PipelineCoordinator(
        ingestion_service=CustomIngestion(),
        extraction_service=CustomExtraction(),
        ai_agent_service=CustomAiAgent(),
        store=custom_store,
    )

    response = await coordinator.run_full_pipeline("custom.pdf", b"test")

    assert response.success is True
    assert response.document_id == "custom-p1-id"
    assert response.course.code == "CS 25100"
    assert len(response.events) == 1
    assert response.events[0].title == "Exam 1"


@pytest.mark.asyncio
async def test_rule_based_extraction_does_not_invent_times_or_events():
    coordinator = PipelineCoordinator()

    dated = await coordinator.run_full_pipeline(
        filename="s.txt",
        content=b"Course: CS 18000\nHomework 1: Due September 18, 2026",
        content_type="text/plain",
    )
    assert dated.events_count >= 1
    assert all(e.time is None for e in dated.events)

    empty = await coordinator.run_full_pipeline(
        filename="s.txt",
        content=b"Course: CS 18000\nWelcome to the course. No dates are listed here.",
        content_type="text/plain",
    )
    assert empty.events_count == 0

import time
from typing import List, Optional
from app.core.exceptions import (
    AiProcessingError,
    DocumentNotFoundError,
    ExtractionFailedError,
    FileValidationError,
    PipelineStepError,
)
from app.core.logging import logger
from app.models.document import DocumentMetadata, DocumentStatus, ExtractionResult
from app.models.event import AiAnalysisResult, CalendarEvent, CourseInfo, NonTimeSpecificReminder
from app.models.pipeline import (
    PipelineProcessResponse,
    PipelineStepMetric,
    PipelineStepName,
    StepStatus,
)
from app.services.ai_agent import DefaultAiAgentService
from app.services.extraction import DefaultExtractionService
from app.services.ingestion import DefaultIngestionService
from app.services.interfaces import (
    IAiAgentService,
    IExtractionService,
    IIngestionService,
)
from app.storage.document_store import DocumentStore, get_document_store


class PipelineCoordinator:
    """
    Person 4: Core Pipeline Coordinator
    Orchestrates the entire document ingestion -> extraction -> AI analysis -> calendar event persistence.
    """

    def __init__(
        self,
        ingestion_service: Optional[IIngestionService] = None,
        extraction_service: Optional[IExtractionService] = None,
        ai_agent_service: Optional[IAiAgentService] = None,
        store: Optional[DocumentStore] = None,
    ):
        self.ingestion = ingestion_service or DefaultIngestionService()
        self.extraction = extraction_service or DefaultExtractionService()
        self.ai_agent = ai_agent_service or DefaultAiAgentService()
        self.store = store or get_document_store()

    async def run_full_pipeline(
        self, filename: str, content: bytes, content_type: Optional[str] = None
    ) -> PipelineProcessResponse:
        """
        Execute Person 1 -> Person 2 -> Person 3 in sequence.
        Collects metrics, manages document state transitions, and persists extracted items.
        """
        overall_start = time.perf_counter()
        metrics: List[PipelineStepMetric] = []
        doc_metadata: Optional[DocumentMetadata] = None

        # Step 1: Ingestion (Person 1)
        step_metric = PipelineStepMetric(step=PipelineStepName.INGESTION, status=StepStatus.RUNNING)
        step_start = time.perf_counter()
        try:
            doc_metadata = await self.ingestion.ingest_file(filename, content, content_type)
            self.store.save_document(doc_metadata)
            step_metric.status = StepStatus.COMPLETED
            step_metric.duration_sec = time.perf_counter() - step_start
            metrics.append(step_metric)
        except Exception as exc:
            step_metric.status = StepStatus.FAILED
            step_metric.error = str(exc)
            step_metric.duration_sec = time.perf_counter() - step_start
            metrics.append(step_metric)
            logger.error(f"Pipeline Step 1 (Ingestion) failed: {exc}")
            raise FileValidationError(f"Ingestion failed: {str(exc)}")

        doc_id = doc_metadata.document_id

        # Step 2: Extraction (Person 2)
        step_metric = PipelineStepMetric(step=PipelineStepName.EXTRACTION, status=StepStatus.RUNNING)
        step_start = time.perf_counter()
        extraction_result: Optional[ExtractionResult] = None
        try:
            doc_metadata.status = DocumentStatus.EXTRACTING
            self.store.save_document(doc_metadata)

            extraction_result = await self.extraction.extract_text(doc_metadata)
            self.store.save_extraction(extraction_result)

            doc_metadata.status = DocumentStatus.EXTRACTED
            self.store.save_document(doc_metadata)

            step_metric.status = StepStatus.COMPLETED
            step_metric.duration_sec = time.perf_counter() - step_start
            metrics.append(step_metric)
        except Exception as exc:
            step_metric.status = StepStatus.FAILED
            step_metric.error = str(exc)
            step_metric.duration_sec = time.perf_counter() - step_start
            metrics.append(step_metric)

            doc_metadata.status = DocumentStatus.FAILED
            doc_metadata.error_message = f"Extraction failed: {str(exc)}"
            self.store.save_document(doc_metadata)

            logger.error(f"Pipeline Step 2 (Extraction) failed for doc {doc_id}: {exc}")
            raise ExtractionFailedError(doc_id, str(exc))

        # Step 3: AI Analysis (Person 3)
        step_metric = PipelineStepMetric(step=PipelineStepName.AI_ANALYSIS, status=StepStatus.RUNNING)
        step_start = time.perf_counter()
        ai_result: Optional[AiAnalysisResult] = None
        try:
            doc_metadata.status = DocumentStatus.ANALYZING
            self.store.save_document(doc_metadata)

            ai_result = await self.ai_agent.analyze_document(extraction_result)

            step_metric.status = StepStatus.COMPLETED
            step_metric.duration_sec = time.perf_counter() - step_start
            metrics.append(step_metric)
        except Exception as exc:
            step_metric.status = StepStatus.FAILED
            step_metric.error = str(exc)
            step_metric.duration_sec = time.perf_counter() - step_start
            metrics.append(step_metric)

            doc_metadata.status = DocumentStatus.FAILED
            doc_metadata.error_message = f"AI Agent failed: {str(exc)}"
            self.store.save_document(doc_metadata)

            logger.error(f"Pipeline Step 3 (AI Analysis) failed for doc {doc_id}: {exc}")
            raise AiProcessingError(doc_id, str(exc))

        # Step 4: Event Storage & Finalization
        step_metric = PipelineStepMetric(step=PipelineStepName.PERSISTENCE, status=StepStatus.RUNNING)
        step_start = time.perf_counter()
        try:
            if ai_result.course:
                self.store.save_course(doc_id, ai_result.course)

            self.store.save_events(ai_result.events)
            self.store.save_reminders(ai_result.reminders)

            doc_metadata.status = DocumentStatus.COMPLETED
            self.store.save_document(doc_metadata)

            step_metric.status = StepStatus.COMPLETED
            step_metric.duration_sec = time.perf_counter() - step_start
            metrics.append(step_metric)
        except Exception as exc:
            step_metric.status = StepStatus.FAILED
            step_metric.error = str(exc)
            step_metric.duration_sec = time.perf_counter() - step_start
            metrics.append(step_metric)
            raise PipelineStepError("persistence", str(exc))

        total_duration = time.perf_counter() - overall_start

        return PipelineProcessResponse(
            success=True,
            document_id=doc_id,
            status=DocumentStatus.COMPLETED,
            filename=filename,
            course=ai_result.course,
            events_count=len(ai_result.events),
            reminders_count=len(ai_result.reminders),
            events=ai_result.events,
            reminders=ai_result.reminders,
            step_metrics=metrics,
            total_duration_sec=round(total_duration, 4),
        )

    async def process_document_step_extraction(self, document_id: str) -> ExtractionResult:
        """Trigger step 2 manually for an uploaded document."""
        doc = self.store.get_document(document_id)
        if not doc:
            raise DocumentNotFoundError(document_id)

        doc.status = DocumentStatus.EXTRACTING
        self.store.save_document(doc)

        try:
            result = await self.extraction.extract_text(doc)
            self.store.save_extraction(result)
            doc.status = DocumentStatus.EXTRACTED
            self.store.save_document(doc)
            return result
        except Exception as exc:
            doc.status = DocumentStatus.FAILED
            doc.error_message = str(exc)
            self.store.save_document(doc)
            raise ExtractionFailedError(document_id, str(exc))

    async def process_document_step_ai(self, document_id: str) -> AiAnalysisResult:
        """Trigger step 3 manually on an extracted document."""
        doc = self.store.get_document(document_id)
        if not doc:
            raise DocumentNotFoundError(document_id)

        extraction = self.store.get_extraction(document_id)
        if not extraction:
            # If not yet extracted, run extraction first
            extraction = await self.process_document_step_extraction(document_id)

        doc.status = DocumentStatus.ANALYZING
        self.store.save_document(doc)

        try:
            ai_result = await self.ai_agent.analyze_document(extraction)
            if ai_result.course:
                self.store.save_course(document_id, ai_result.course)
            self.store.save_events(ai_result.events)
            self.store.save_reminders(ai_result.reminders)

            doc.status = DocumentStatus.COMPLETED
            self.store.save_document(doc)
            return ai_result
        except Exception as exc:
            doc.status = DocumentStatus.FAILED
            doc.error_message = str(exc)
            self.store.save_document(doc)
            raise AiProcessingError(document_id, str(exc))


# Default coordinator instance
pipeline_coordinator = PipelineCoordinator()


def get_pipeline_coordinator() -> PipelineCoordinator:
    return pipeline_coordinator

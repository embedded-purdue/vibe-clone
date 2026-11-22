from abc import ABC, abstractmethod
from typing import Optional
from app.models.document import DocumentMetadata, ExtractionResult
from app.models.event import AiAnalysisResult


class IIngestionService(ABC):
    """
    Person 1 Contract: Document Ingestion
    Accept, validate, generate IDs, and store files safely.
    """

    @abstractmethod
    async def validate_file(self, filename: str, file_size: int, content_type: Optional[str] = None) -> bool:
        """Validate file type, extension, size, and basic security checks."""
        pass

    @abstractmethod
    async def ingest_file(
        self,
        filename: str,
        content: bytes,
        content_type: Optional[str] = None,
    ) -> DocumentMetadata:
        """Process and store the file, returning normalized DocumentMetadata."""
        pass


class IExtractionService(ABC):
    """
    Person 2 Contract: Document Extraction
    Extract clean, structured text and sections from documents (PDF, DOCX, TXT, OCR).
    """

    @abstractmethod
    async def extract_text(self, metadata: DocumentMetadata) -> ExtractionResult:
        """Turn the stored document into clean structured text, preserving sections/tables."""
        pass


class IAiAgentService(ABC):
    """
    Person 3 Contract: DocuReader AI Agent
    Analyze cleaned document text to extract course details, calendar events, and reminders.
    """

    @abstractmethod
    async def analyze_document(self, extraction: ExtractionResult) -> AiAnalysisResult:
        """Analyze text and return structured calendar events, course info, and study tasks."""
        pass

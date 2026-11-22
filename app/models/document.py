from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class DocumentStatus(str, Enum):
    UPLOADED = "uploaded"
    EXTRACTING = "extracting"
    EXTRACTED = "extracted"
    ANALYZING = "analyzing"
    COMPLETED = "completed"
    FAILED = "failed"


# --- Person 1: Document Ingestion Models ---

class DocumentMetadata(BaseModel):
    """Metadata recorded during document ingestion."""
    document_id: str = Field(..., description="Unique document ID (e.g. UUID)")
    filename: str = Field(..., description="Original uploaded filename")
    file_type: str = Field(..., description="Normalized file extension/type (pdf, docx, txt, etc.)")
    mime_type: str = Field(..., description="MIME type of uploaded file")
    file_size_bytes: int = Field(..., description="Size of file in bytes")
    file_path: str = Field(..., description="Path where file is stored")
    status: DocumentStatus = Field(default=DocumentStatus.UPLOADED, description="Current processing status")
    uploaded_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc), description="Timestamp of upload")
    checksum_sha256: Optional[str] = Field(default=None, description="SHA-256 hash of file content")
    error_message: Optional[str] = Field(default=None, description="Error details if status is failed")


class DocumentUploadResponse(BaseModel):
    """Response returned when a file is ingested."""
    document_id: str
    filename: str
    file_type: str
    file_path: str
    file_size_bytes: int
    status: DocumentStatus
    uploaded_at: datetime


# --- Person 2: Document Extraction Models ---

class DocumentSection(BaseModel):
    """Structural section extracted from document (headings, tables, text blocks)."""
    title: Optional[str] = Field(default=None, description="Section heading")
    content: str = Field(..., description="Extracted text within section")
    page_number: Optional[int] = Field(default=None, description="Page number if applicable")
    section_type: str = Field(default="paragraph", description="Type: heading, paragraph, table, list")


class ExtractionResult(BaseModel):
    """Output produced by Person 2's extraction engine."""
    document_id: str
    full_text: str = Field(..., description="Cleaned, full extracted text")
    sections: List[DocumentSection] = Field(default_factory=list, description="Extracted structural sections")
    page_count: Optional[int] = Field(default=1, description="Total document pages")
    has_tables: bool = Field(default=False, description="Whether tables were detected")
    extracted_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    char_count: int = Field(default=0)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class ExtractionResponse(BaseModel):
    """API response for the extraction endpoint."""
    document_id: str
    status: DocumentStatus
    char_count: int
    page_count: Optional[int]
    sample_text: str = Field(..., description="First 200 characters preview of extracted text")
    sections_count: int

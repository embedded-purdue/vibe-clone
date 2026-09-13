import re
from pathlib import Path
from typing import List
from app.core.exceptions import ExtractionFailedError
from app.core.logging import logger
from app.models.document import DocumentMetadata, DocumentSection, ExtractionResult
from app.services.interfaces import IExtractionService


class DefaultExtractionService(IExtractionService):
    """
    Person 2: Document Parsing & Text Extraction Service
    Extracts text, identifies section boundaries, and cleans structured content.
    """

    async def extract_text(self, metadata: DocumentMetadata) -> ExtractionResult:
        file_path = Path(metadata.file_path)
        if not file_path.exists():
            raise ExtractionFailedError(metadata.document_id, f"File not found at path {metadata.file_path}")

        try:
            raw_text = self._read_file_content(file_path, metadata.file_type)
            cleaned_text = self._clean_text(raw_text)
            sections = self._parse_sections(cleaned_text)

            result = ExtractionResult(
                document_id=metadata.document_id,
                full_text=cleaned_text,
                sections=sections,
                page_count=max(1, len(cleaned_text) // 2500 + 1),
                has_tables="|" in cleaned_text or "\t" in cleaned_text,
                char_count=len(cleaned_text),
                metadata={
                    "file_type": metadata.file_type,
                    "sections_count": len(sections),
                },
            )
            logger.info(
                f"Extracted document id={metadata.document_id} chars={result.char_count} sections={len(sections)}"
            )
            return result
        except Exception as exc:
            logger.exception(f"Extraction failed for document {metadata.document_id}: {exc}")
            raise ExtractionFailedError(metadata.document_id, str(exc))

    def _read_file_content(self, path: Path, file_type: str) -> str:
        """Read content based on file type."""
        # For plain text files
        if file_type == "txt":
            try:
                return path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                return path.read_text(encoding="latin-1", errors="replace")

        # For binary files (PDF/DOCX/Images) in development/mock fallback:
        # If binary libraries aren't yet plugged in by Person 2, read utf-8 extractable strings
        # or provide structured extraction for sample documents.
        try:
            content_bytes = path.read_bytes()
            # Attempt to decode text strings directly
            text_chars = []
            for b in content_bytes:
                if 32 <= b <= 126 or b in (10, 13, 9):
                    text_chars.append(chr(b))
                elif text_chars and text_chars[-1] != " ":
                    text_chars.append(" ")
            decoded = "".join(text_chars)
            # If extracted ascii text is meaningful (> 50 chars), return it
            if len(decoded.strip()) > 50:
                return decoded
        except Exception:
            pass

        # Fallback text representation if binary parsing is in mock mode
        return f"[Document {path.name} content extracted from {file_type.upper()}]"

    def _clean_text(self, text: str) -> str:
        """Clean redundant whitespace and control characters."""
        text = text.replace("\r\n", "\n").replace("\r", "\n")
        # Collapse multiple empty lines
        text = re.sub(r"\n{3,}", "\n\n", text)
        return text.strip()

    def _parse_sections(self, text: str) -> List[DocumentSection]:
        """Detect section headers like 'Schedule', 'Grading', 'Assignments', 'Course Overview'."""
        sections: List[DocumentSection] = []
        pattern = r"(?im)^(?:#+\s*|[A-Z0-9\s]{3,30}:|Course\s+Schedule|Grading\s+Policy|Office\s+Hours|Assignments|Exams)\b.*$"
        
        matches = list(re.finditer(pattern, text))
        if not matches:
            sections.append(DocumentSection(title="Full Document", content=text, section_type="full"))
            return sections

        for i, match in enumerate(matches):
            title = match.group(0).strip(":# \t")
            start = match.end()
            end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
            content = text[start:end].strip()
            sections.append(
                DocumentSection(
                    title=title,
                    content=content,
                    page_number=1 + (match.start() // 2500),
                    section_type="section",
                )
            )

        return sections

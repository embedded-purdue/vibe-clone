import hashlib
import uuid
from pathlib import Path
from typing import Optional
from app.core.config import get_settings
from app.core.exceptions import FileValidationError
from app.core.logging import logger
from app.models.document import DocumentMetadata, DocumentStatus
from app.services.interfaces import IIngestionService


class DefaultIngestionService(IIngestionService):
    """
    Person 1: Document Ingestion Service
    Handles file validation, ID generation, safe storage, and metadata extraction.
    """

    def __init__(self, upload_dir: Optional[Path] = None):
        self.settings = get_settings()
        self.upload_dir = upload_dir or self.settings.UPLOAD_DIR
        self.upload_dir.mkdir(parents=True, exist_ok=True)

    async def validate_file(
        self, filename: str, file_size: int, content_type: Optional[str] = None
    ) -> bool:
        if not filename or "." not in filename:
            raise FileValidationError("Invalid filename: filename must include a valid extension.")

        extension = filename.rsplit(".", 1)[-1].lower()
        if extension not in self.settings.ALLOWED_EXTENSIONS:
            allowed = ", ".join(self.settings.ALLOWED_EXTENSIONS)
            raise FileValidationError(
                f"Unsupported file type '.{extension}'. Allowed types: {allowed}",
                details={"filename": filename, "extension": extension, "allowed": self.settings.ALLOWED_EXTENSIONS},
            )

        max_bytes = self.settings.MAX_FILE_SIZE_MB * 1024 * 1024
        if file_size > max_bytes:
            raise FileValidationError(
                f"File size exceeds limit of {self.settings.MAX_FILE_SIZE_MB}MB.",
                details={"file_size_bytes": file_size, "max_bytes": max_bytes},
            )

        if file_size == 0:
            raise FileValidationError("Uploaded file is empty (0 bytes).")

        return True

    async def ingest_file(
        self,
        filename: str,
        content: bytes,
        content_type: Optional[str] = None,
    ) -> DocumentMetadata:
        file_size = len(content)
        await self.validate_file(filename, file_size, content_type)

        doc_id = str(uuid.uuid4())
        extension = filename.rsplit(".", 1)[-1].lower()
        safe_filename = f"{doc_id}_{filename}"
        target_path = self.upload_dir / safe_filename

        # Write file securely to disk
        try:
            with open(target_path, "wb") as f:
                f.write(content)
        except Exception as exc:
            logger.exception(f"Failed to persist file '{filename}' to disk: {exc}")
            raise FileValidationError(f"Could not store uploaded file: {str(exc)}")

        # Compute SHA256 checksum
        checksum = hashlib.sha256(content).hexdigest()
        detected_mime = content_type or f"application/{extension}"

        metadata = DocumentMetadata(
            document_id=doc_id,
            filename=filename,
            file_type=extension,
            mime_type=detected_mime,
            file_size_bytes=file_size,
            file_path=str(target_path.resolve()),
            status=DocumentStatus.UPLOADED,
            checksum_sha256=checksum,
        )

        logger.info(
            f"Ingested document id={doc_id} filename='{filename}' type='{extension}' size={file_size} bytes"
        )
        return metadata

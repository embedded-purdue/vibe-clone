from typing import Any, Dict, Optional
from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from app.core.logging import correlation_id_ctx, logger


class DocuReaderException(Exception):
    """Base exception for DocuReader backend."""

    def __init__(
        self,
        message: str,
        status_code: int = status.HTTP_500_INTERNAL_SERVER_ERROR,
        error_code: str = "INTERNAL_ERROR",
        details: Optional[Dict[str, Any]] = None,
    ):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details or {}


class DocumentNotFoundError(DocuReaderException):
    """Document not found error."""

    def __init__(self, document_id: str):
        super().__init__(
            message=f"Document with ID '{document_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="DOCUMENT_NOT_FOUND",
            details={"document_id": document_id},
        )


class FileValidationError(DocuReaderException):
    """File upload validation error."""

    def __init__(self, message: str, details: Optional[Dict[str, Any]] = None):
        super().__init__(
            message=message,
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="FILE_VALIDATION_ERROR",
            details=details,
        )


class ExtractionFailedError(DocuReaderException):
    """Document text extraction failed (Person 2)."""

    def __init__(self, document_id: str, reason: str):
        super().__init__(
            message=f"Extraction failed for document '{document_id}': {reason}",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            error_code="EXTRACTION_FAILED",
            details={"document_id": document_id, "reason": reason},
        )


class AiProcessingError(DocuReaderException):
    """AI Agent processing failed (Person 3)."""

    def __init__(self, document_id: str, reason: str):
        super().__init__(
            message=f"AI Agent failed for document '{document_id}': {reason}",
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="AI_AGENT_ERROR",
            details={"document_id": document_id, "reason": reason},
        )


class PipelineStepError(DocuReaderException):
    """Error during pipeline orchestration."""

    def __init__(self, step: str, reason: str, details: Optional[Dict[str, Any]] = None):
        super().__init__(
            message=f"Pipeline error at step '{step}': {reason}",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="PIPELINE_ERROR",
            details={"step": step, "reason": reason, **(details or {})},
        )


def register_exception_handlers(app: FastAPI) -> None:
    """Register custom exception handlers with FastAPI application."""

    @app.exception_handler(DocuReaderException)
    async def docureader_exception_handler(request: Request, exc: DocuReaderException):
        cid = correlation_id_ctx.get()
        logger.warning(
            f"DocuReaderException [{exc.error_code}]: {exc.message} | URL: {request.url.path}"
        )
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "success": False,
                "error": {
                    "code": exc.error_code,
                    "message": exc.message,
                    "details": exc.details,
                    "correlation_id": cid,
                },
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        cid = correlation_id_ctx.get()
        logger.exception(f"Unhandled Exception: {str(exc)} | URL: {request.url.path}")
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "success": False,
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected error occurred while processing the request.",
                    "details": {"exception": str(exc)},
                    "correlation_id": cid,
                },
            },
        )

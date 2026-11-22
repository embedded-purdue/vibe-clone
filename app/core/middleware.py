import time
import uuid
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response
from app.core.logging import correlation_id_ctx, logger


class CorrelationAndTimingMiddleware(BaseHTTPMiddleware):
    """Middleware that assigns a correlation ID and records execution duration."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        correlation_id = request.headers.get("X-Correlation-ID") or str(uuid.uuid4())
        token = correlation_id_ctx.set(correlation_id)

        start_time = time.perf_counter()
        logger.info(f"Incoming Request: {request.method} {request.url.path}")

        try:
            response = await call_next(request)
            process_time = time.perf_counter() - start_time
            response.headers["X-Correlation-ID"] = correlation_id
            response.headers["X-Process-Time-Sec"] = f"{process_time:.4f}"
            logger.info(
                f"Completed Request: {request.method} {request.url.path} "
                f"status={response.status_code} duration={process_time:.4f}s"
            )
            return response
        except Exception:
            process_time = time.perf_counter() - start_time
            logger.error(
                f"Request Failed: {request.method} {request.url.path} duration={process_time:.4f}s"
            )
            raise
        finally:
            correlation_id_ctx.reset(token)

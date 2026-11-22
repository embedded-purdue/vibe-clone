import logging
import sys
from contextvars import ContextVar

# Context variable for request correlation ID
correlation_id_ctx: ContextVar[str] = ContextVar("correlation_id", default="system")


class CorrelationIdFilter(logging.Filter):
    """Logging filter that injects correlation ID into log records."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.correlation_id = correlation_id_ctx.get()
        return True


def setup_logging(debug: bool = True) -> logging.Logger:
    """Configure structured console logging."""
    log_level = logging.DEBUG if debug else logging.INFO

    formatter = logging.Formatter(
        "[%(asctime)s] [%(levelname)s] [cid:%(correlation_id)s] [%(name)s]: %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(formatter)
    handler.addFilter(CorrelationIdFilter())

    logger = logging.getLogger("docureader")
    logger.setLevel(log_level)
    logger.handlers.clear()
    logger.addHandler(handler)
    logger.propagate = False

    return logger


logger = setup_logging()

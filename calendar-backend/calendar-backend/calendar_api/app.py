"""Dependency-free WSGI API. Use a production WSGI server for deployment."""
import hashlib
import hmac
import json
import logging
import re
from email.parser import BytesParser
from email.policy import default
from http import HTTPStatus
from time import monotonic
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from .pipeline import ApiError, Document, Pipeline, TextParser, DemoReader, Deduplicator
from .storage import Repository

LOGGER = logging.getLogger("calendar_api")
MAX_BODY = 5 * 1024 * 1024


class Application:
    def __init__(self, repository: Repository, tokens: dict[str, str], pipeline: Pipeline | None = None):
        if not isinstance(tokens, dict) or not tokens or any(not isinstance(k, str) or len(k) < 32 or not isinstance(v, str) or not v.strip() for k, v in tokens.items()):
            raise ValueError("Configure API tokens of at least 32 characters mapped to nonempty user IDs")
        self.repository, self.tokens = repository, tokens
        self.pipeline = pipeline or Pipeline(TextParser(), DemoReader(), Deduplicator())

    def authenticate(self, environ):
        authorization = environ.get("HTTP_AUTHORIZATION", "")
        token = authorization[7:] if authorization.startswith("Bearer ") else ""
        for configured, owner in self.tokens.items():
            if hmac.compare_digest(token.encode(), configured.encode()):
                return owner
        raise ApiError(401, "unauthorized", "A valid bearer token is required.")

    def upload(self, environ):
        if environ.get("HTTP_TRANSFER_ENCODING"):
            raise ApiError(400, "unsupported_transfer_encoding", "Send a Content-Length header.")
        try:
            length = int(environ.get("CONTENT_LENGTH", ""))
        except (ValueError, TypeError):
            raise ApiError(411, "length_required", "Content-Length is required.") from None
        if length > MAX_BODY:
            raise ApiError(413, "upload_too_large", "Maximum request size is 5 MiB.")
        if length <= 0:
            raise ApiError(400, "empty_upload", "Upload a document.")
        content_type = environ.get("CONTENT_TYPE", "")
        if "\r" in content_type or "\n" in content_type or len(content_type) > 1000:
            raise ApiError(400, "invalid_content_type", "Invalid Content-Type header.")
        if not content_type.lower().startswith("multipart/form-data;"):
            raise ApiError(415, "unsupported_media_type", "Use multipart/form-data with one file field.")
        body = environ["wsgi.input"].read(length)
        if len(body) != length:
            raise ApiError(400, "truncated_upload", "Upload body is incomplete.")
        message = BytesParser(policy=default).parsebytes(b"Content-Type: " + content_type.encode("ascii", errors="replace") + b"\r\nMIME-Version: 1.0\r\n\r\n" + body)
        if not message.is_multipart() or message.defects:
            raise ApiError(400, "invalid_multipart", "Malformed multipart upload.")
        fields = {}
        for part in message.iter_parts():
            name = part.get_param("name", header="content-disposition")
            if part.defects or part.is_multipart() or part.get_content_disposition() != "form-data" or name not in {"file", "timezone"} or name in fields:
                raise ApiError(400, "invalid_fields", "Send exactly one file and an optional timezone.")
            if part.get("Content-Transfer-Encoding"):
                raise ApiError(400, "invalid_encoding", "Encoded multipart fields are unsupported.")
            fields[name] = part
        if "file" not in fields or not fields["file"].get_filename():
            raise ApiError(400, "missing_file", "The file field must include a filename.")
        file = fields["file"]
        filename = file.get_filename().replace("\\", "/").rsplit("/", 1)[-1]
        if not filename or len(filename) > 255:
            raise ApiError(400, "invalid_filename", "Invalid filename.")
        content = file.get_payload(decode=True)
        if not content:
            raise ApiError(422, "empty_document", "Document contains no data.")
        timezone = "UTC"
        if "timezone" in fields:
            try:
                timezone = fields["timezone"].get_payload(decode=True).decode("utf-8").strip()
                if len(timezone) > 100:
                    raise ValueError()
                ZoneInfo(timezone)
            except (UnicodeError, ValueError, ZoneInfoNotFoundError):
                raise ApiError(422, "invalid_timezone", "Use an installed IANA timezone, such as UTC.") from None
        return Document(filename, file.get_content_type(), content), timezone

    def route(self, environ):
        method, path = environ["REQUEST_METHOD"], environ.get("PATH_INFO", "")
        if path == "/health":
            if method != "GET":
                raise ApiError(405, "method_not_allowed", "Use GET.")
            return 200, {"status": "ok"}
        owner = self.authenticate(environ)
        if path == "/api/documents/analyze":
            if method != "POST":
                raise ApiError(405, "method_not_allowed", "Use POST.")
            document, timezone = self.upload(environ)
            # Metadata is included because adapters may use filename/type to parse.
            digest = hashlib.sha256(json.dumps([document.filename, document.content_type, timezone]).encode() + b"\x00" + document.content).hexdigest()
            existing = self.repository.find(owner, digest)
            if existing:
                return 200, existing
            events = self.pipeline.analyze(document)
            return 200, self.repository.save(owner, digest, events, timezone)
        if re.fullmatch(r"/api/documents/[0-9a-f-]{36}", path):
            if method != "GET":
                raise ApiError(405, "method_not_allowed", "Use GET.")
            result = self.repository.get(owner, path.rsplit("/", 1)[1])
            if result:
                return 200, result
        raise ApiError(404, "not_found", "Resource not found.")

    def __call__(self, environ, start_response):
        request_id, started = str(uuid4()), monotonic()
        try:
            status, result = self.route(environ)
        except ApiError as error:
            status = error.status
            result = {"error": {"code": error.code, "message": error.message, "request_id": request_id}}
        except Exception:
            status = 500
            result = {"error": {"code": "internal_error", "message": "An internal error occurred.", "request_id": request_id}}
        # Do not log document text, filenames, credentials, URL query strings, or exception messages.
        LOGGER.info(json.dumps({"request_id": request_id, "status": status, "duration_ms": round((monotonic() - started) * 1000, 2)}))
        body = json.dumps(result).encode("utf-8")
        headers = [("Content-Type", "application/json; charset=utf-8"), ("Content-Length", str(len(body))), ("X-Request-ID", request_id), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff")]
        if status == 401:
            headers.append(("WWW-Authenticate", "Bearer"))
        if status == 405:
            headers.append(("Allow", "POST" if environ.get("PATH_INFO") == "/api/documents/analyze" else "GET"))
        start_response(f"{status} {HTTPStatus(status).phrase}", headers)
        return [body]

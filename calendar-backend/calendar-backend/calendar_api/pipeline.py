"""Person 1 (parser) -> Person 2 (reader) -> Person 3 (organizer).

Adapters are synchronous and must enforce timeouts on external service calls.
The bundled adapters are deterministic demos, not OCR or AI implementations.
"""
from dataclasses import dataclass, asdict
from datetime import date, time
from typing import Protocol
import re


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


@dataclass(frozen=True)
class Document:
    filename: str
    content_type: str
    content: bytes


@dataclass(frozen=True)
class Event:
    title: str
    type: str
    date: str | None = None
    time: str | None = None
    location: str | None = None
    importance: str = "normal"


class Parser(Protocol):
    def parse(self, document: Document) -> str: ...


class Reader(Protocol):
    def extract(self, text: str) -> list[Event]: ...


class Organizer(Protocol):
    def organize(self, events: list[Event]) -> list[Event]: ...


def _parse_clock(value: str) -> time:
    # Python 3.14's time.fromisoformat accepts "24:00"; reject it explicitly.
    if value.startswith("24"):
        raise ValueError("Invalid time")
    return time.fromisoformat(value)


def validate_events(events: list[Event]) -> list[Event]:
    if not isinstance(events, list) or len(events) > 2000:
        raise ValueError("Expected at most 2000 events")
    for event in events:
        if not isinstance(event, Event):
            raise ValueError("Expected Event objects")
        if not isinstance(event.title, str) or not event.title.strip() or len(event.title) > 500:
            raise ValueError("Invalid event title")
        if event.type not in {"assignment", "exam", "meeting", "reminder", "other"}:
            raise ValueError("Invalid event type")
        if event.importance not in {"low", "normal", "high"}:
            raise ValueError("Invalid importance")
        if event.date is not None:
            if not isinstance(event.date, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", event.date):
                raise ValueError("Invalid date format")
            date.fromisoformat(event.date)
        if event.time is not None:
            if event.date is None or not isinstance(event.time, str) or not re.fullmatch(r"\d{2}:\d{2}", event.time):
                raise ValueError("Invalid time format")
            _parse_clock(event.time)
        if event.location is not None and (not isinstance(event.location, str) or len(event.location) > 500):
            raise ValueError("Invalid location")
    return events


class TextParser:
    def parse(self, document: Document) -> str:
        if document.content_type not in {"text/plain", "text/markdown"}:
            raise ApiError(415, "unsupported_document", "Demo parser accepts UTF-8 text or Markdown; configure an OCR/document parser for other formats.")
        try:
            text = document.content.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ApiError(422, "invalid_encoding", "Document must be UTF-8 text.") from None
        if not text.strip() or "\x00" in text:
            raise ApiError(422, "invalid_document", "Document is empty or contains binary data.")
        return text


class DemoReader:
    """Explicit ISO dates only. Undated reminders start with 'Reminder:'."""
    def extract(self, text: str) -> list[Event]:
        events = []
        for line in text.splitlines():
            line = line.strip()
            if not line:
                continue
            match = re.search(r"\b\d{4}-\d{2}-\d{2}\b", line)
            if not match:
                if line.lower().startswith("reminder:"):
                    events.append(Event(line[9:].strip(), "reminder"))
                continue
            day = match.group()
            try:
                date.fromisoformat(day)
            except ValueError:
                raise ApiError(422, "invalid_date", "Document contains an invalid ISO date.") from None
            clock = re.search(r"\b\d{2}:\d{2}\b", line)
            if clock:
                try:
                    _parse_clock(clock.group())
                except ValueError:
                    raise ApiError(422, "invalid_time", "Document contains an invalid time.") from None
            location = line.split(" @ ", 1)[1].strip() if " @ " in line else None
            title = line[:match.start()].strip(" -:|") or "Untitled event"
            kind = "other"
            for category, keywords in [("exam", ("exam", "midterm", "final", "quiz")), ("assignment", ("homework", "assignment", "project")), ("meeting", ("meeting", "lecture", "office hours"))]:
                if any(re.search(r"\b" + re.escape(word) + r"\b", title.lower()) for word in keywords):
                    kind = category
                    break
            events.append(Event(title, kind, day, clock.group() if clock else None, location, "high" if kind == "exam" else "normal"))
        return events


class Deduplicator:
    def organize(self, events: list[Event]) -> list[Event]:
        unique = {}
        rank = {"low": 0, "normal": 1, "high": 2}
        for event in events:
            key = (" ".join(event.title.casefold().split()), event.type, event.date, event.time, (event.location or "").casefold())
            if key not in unique or rank[event.importance] > rank[unique[key].importance]:
                unique[key] = event
        return sorted(unique.values(), key=lambda event: (event.date is None, event.date or "", event.time or "", event.title))


class Pipeline:
    def __init__(self, parser: Parser, reader: Reader, organizer: Organizer):
        self.parser, self.reader, self.organizer = parser, reader, organizer

    def analyze(self, document: Document) -> list[dict]:
        try:
            text = self.parser.parse(document)
            if not isinstance(text, str) or not text.strip() or len(text) > 2_000_000:
                raise ValueError("Invalid parser output")
            extracted = validate_events(self.reader.extract(text))
            organized = validate_events(self.organizer.organize(extracted))
            return [asdict(event) for event in organized]
        except ApiError:
            raise
        except TimeoutError:
            raise ApiError(504, "pipeline_timeout", "A document processing service timed out.") from None
        except Exception:
            raise ApiError(502, "pipeline_failed", "A document processing stage failed or returned invalid output.") from None

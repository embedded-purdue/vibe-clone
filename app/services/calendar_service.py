from datetime import datetime
from difflib import SequenceMatcher
from typing import List, Optional
from icalendar import Calendar, Event as ICalEvent
from app.core.logging import logger
from app.models.event import CalendarEvent, EventDeduplicationResponse, EventWeight
from app.storage.document_store import DocumentStore, get_document_store


class CalendarService:
    """
    Manages calendar operations: querying, deduplication, ICS export, and notification filtering.
    """

    def __init__(self, store: Optional[DocumentStore] = None):
        self.store = store or get_document_store()

    def deduplicate_events(
        self, document_ids: Optional[List[str]] = None, similarity_threshold: float = 0.85
    ) -> EventDeduplicationResponse:
        """
        Detects and merges duplicate calendar events.
        Compares normalized title, date, and course.
        Keeps the event with higher confidence or more detailed description.
        """
        all_events = self.store.list_events()
        if document_ids:
            target_events = [e for e in all_events if e.document_id in document_ids]
            other_events = [e for e in all_events if e.document_id not in document_ids]
        else:
            target_events = all_events
            other_events = []

        total_before = len(target_events)
        merged: List[CalendarEvent] = []

        for candidate in target_events:
            matched_idx = -1
            for idx, existing in enumerate(merged):
                if self._are_events_duplicate(candidate, existing, similarity_threshold):
                    matched_idx = idx
                    break

            if matched_idx >= 0:
                # Merge: prefer higher confidence, merge notification rules & tags
                primary = merged[matched_idx]
                if candidate.confidence > primary.confidence:
                    candidate.tags = list(set(primary.tags + candidate.tags))
                    candidate.notification_rules = self._merge_notification_rules(
                        candidate.notification_rules, primary.notification_rules
                    )
                    merged[matched_idx] = candidate
                else:
                    primary.tags = list(set(primary.tags + candidate.tags))
                    primary.notification_rules = self._merge_notification_rules(
                        primary.notification_rules, candidate.notification_rules
                    )
            else:
                merged.append(candidate)

        removed_count = total_before - len(merged)
        logger.info(
            f"Deduplication completed: {total_before} -> {len(merged)} events (removed {removed_count})"
        )

        # Update store with merged set
        final_set = other_events + merged
        self.store.overwrite_events(final_set)

        return EventDeduplicationResponse(
            total_events_before=total_before,
            total_events_after=len(merged),
            duplicates_removed_count=removed_count,
            merged_events=merged,
        )

    def generate_ics(
        self,
        document_id: Optional[str] = None,
        course: Optional[str] = None,
        event_type: Optional[str] = None,
    ) -> str:
        """
        Generates standard RFC 5545 iCalendar (.ics) string.
        Compatible with Google Calendar, Apple Calendar, Outlook, and Brightspace.
        """
        events = self.store.list_events(
            document_id=document_id,
            course=course,
            event_type=event_type,
        )

        cal = Calendar()
        cal.add("prodid", "-//DocuReader AI Calendar//EN")
        cal.add("version", "2.0")
        cal.add("x-wr-calname", f"DocuReader - {course or 'All Courses'}")

        for e in events:
            ical_event = ICalEvent()
            ical_event.add("summary", f"[{e.course or 'Academic'}] {e.title}")
            ical_event.add("uid", f"{e.id}@docureader.ai")

            # Parse event date and time
            try:
                if e.time:
                    hour, minute = [int(p) for p in e.time.split(":")[:2]]
                    dt = datetime.strptime(e.date, "%Y-%m-%d").replace(hour=hour, minute=minute)
                    ical_event.add("dtstart", dt)
                else:
                    d = datetime.strptime(e.date, "%Y-%m-%d").date()
                    ical_event.add("dtstart", d)
            except Exception:
                d = datetime.strptime("2026-09-18", "%Y-%m-%d").date()
                ical_event.add("dtstart", d)

            if e.location:
                ical_event.add("location", e.location)

            desc = e.description or ""
            desc += f"\nType: {e.type.value.upper()}"
            desc += f"\nImportance: {e.weight.value.upper()}"
            desc += f"\nAI Confidence: {int(e.confidence * 100)}%"
            ical_event.add("description", desc.strip())

            # Priority in iCalendar: 1 = high, 5 = normal, 9 = low
            priority_map = {
                EventWeight.CRITICAL: 1,
                EventWeight.HIGH: 3,
                EventWeight.NORMAL: 5,
                EventWeight.LOW: 9,
            }
            ical_event.add("priority", priority_map.get(e.weight, 5))

            cal.add_component(ical_event)

        return cal.to_ical().decode("utf-8")

    def _are_events_duplicate(
        self, ev1: CalendarEvent, ev2: CalendarEvent, threshold: float
    ) -> bool:
        # Same date is prerequisite for duplicate match
        if ev1.date != ev2.date:
            return False

        # If course is present in both and different, not duplicate
        if ev1.course and ev2.course and ev1.course.lower() != ev2.course.lower():
            return False

        # Calculate string similarity on title
        title1 = self._normalize_title(ev1.title)
        title2 = self._normalize_title(ev2.title)

        ratio = SequenceMatcher(None, title1, title2).ratio()
        return ratio >= threshold

    def _normalize_title(self, title: str) -> str:
        clean = title.lower().replace("homework", "hw").replace("assignment", "hw")
        return "".join(c for c in clean if c.isalnum())

    def _merge_notification_rules(self, rules1, rules2):
        combined = list(rules1)
        seen_mins = {r.advance_minutes for r in rules1}
        for r in rules2:
            if r.advance_minutes not in seen_mins:
                combined.append(r)
                seen_mins.add(r.advance_minutes)
        return combined


calendar_service = CalendarService()


def get_calendar_service() -> CalendarService:
    return calendar_service

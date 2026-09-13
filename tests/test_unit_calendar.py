from app.models.event import CalendarEvent, EventType, EventWeight, NotificationRule
from app.services.calendar_service import CalendarService
from app.storage.document_store import DocumentStore


def test_calendar_deduplication():
    store = DocumentStore()
    service = CalendarService(store=store)

    # Add duplicate events: "Homework 1" vs "HW 1" on same date
    event1 = CalendarEvent(
        title="Homework 1",
        date="2026-09-18",
        course="CS 18000",
        confidence=0.95,
        type=EventType.ASSIGNMENT,
        tags=["hw"],
        notification_rules=[NotificationRule(advance_minutes=1440)],
    )
    event2 = CalendarEvent(
        title="HW 1",
        date="2026-09-18",
        course="CS 18000",
        confidence=0.98,
        type=EventType.ASSIGNMENT,
        tags=["syllabus"],
        notification_rules=[NotificationRule(advance_minutes=720)],
    )
    # Different event
    event3 = CalendarEvent(
        title="Midterm 1",
        date="2026-10-05",
        course="CS 18000",
        confidence=0.94,
        type=EventType.EXAM,
    )

    store.save_events([event1, event2, event3])

    dedup_res = service.deduplicate_events()

    assert dedup_res.total_events_before == 3
    assert dedup_res.total_events_after == 2
    assert dedup_res.duplicates_removed_count == 1

    # Higher confidence event should be preserved
    hw_event = [e for e in dedup_res.merged_events if "1" in e.title and e.type == EventType.ASSIGNMENT][0]
    assert hw_event.confidence == 0.98
    # Merged tags
    assert "hw" in hw_event.tags and "syllabus" in hw_event.tags


def test_calendar_ics_generation():
    store = DocumentStore()
    service = CalendarService(store=store)

    event = CalendarEvent(
        title="Midterm Exam 1",
        date="2026-10-05",
        time="19:00",
        location="Elliott Hall of Music",
        course="CS 18000",
        weight=EventWeight.CRITICAL,
        description="Covers Modules 1-4",
    )
    store.save_events([event])

    ics_data = service.generate_ics(course="CS 18000")

    assert "BEGIN:VCALENDAR" in ics_data
    assert "END:VCALENDAR" in ics_data
    assert "BEGIN:VEVENT" in ics_data
    assert "SUMMARY:[CS 18000] Midterm Exam 1" in ics_data
    assert "LOCATION:Elliott Hall of Music" in ics_data
    assert "PRIORITY:1" in ics_data

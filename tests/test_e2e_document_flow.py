from fastapi.testclient import TestClient


def test_complete_e2e_document_to_calendar_flow(client: TestClient, sample_txt_file):
    """
    Complete End-to-End Document Flow Test for Person 4:
    1. Ingestion: Accepts document upload
    2. Extraction: Turns document into clean structured text
    3. AI Agent: Analyzes syllabus and extracts calendar/study events + policies
    4. Storage & Calendar: Persists events, serves API queries, and exports .ics calendar
    """
    filename, content, mime = sample_txt_file

    # Step 1 & 2 & 3: Run pipeline
    response = client.post(
        "/api/documents/analyze",
        files={"file": (filename, content, mime)},
    )
    assert response.status_code == 200
    res_data = response.json()

    assert res_data["success"] is True
    doc_id = res_data["document_id"]
    assert doc_id is not None
    assert res_data["status"] == "completed"

    # Verify course identification (Person 3)
    course = res_data["course"]
    assert course is not None
    assert "CS 18000" in course["code"]
    assert "Gustavo Rodriguez" in course["instructor"]

    # Verify events extracted
    events = res_data["events"]
    assert len(events) >= 4

    # Verify homework, midterm, project, final event types
    event_titles = [e["title"].lower() for e in events]
    assert any("homework 1" in t for t in event_titles)
    assert any("midterm 1" in t for t in event_titles)
    assert any("project 1" in t for t in event_titles)
    assert any("final exam" in t for t in event_titles)

    # Verify confidence scores and weights
    for event in events:
        assert 0.0 <= event["confidence"] <= 1.0
        assert event["date"] is not None
        assert event["type"] in [
            "assignment", "exam", "quiz", "project", "reading", "lecture", "office_hours", "reminder", "other"
        ]

    # Verify non-time-specific reminders (late policy, grading breakdown)
    reminders = res_data["reminders"]
    assert len(reminders) >= 1
    rem_categories = [r["category"] for r in reminders]
    assert "grading" in rem_categories or "policy" in rem_categories

    # Step 4: Verify calendar querying by course
    calendar_res = client.get("/api/v1/events?course=CS 18000")
    assert calendar_res.status_code == 200
    calendar_events = calendar_res.json()
    assert len(calendar_events) == len(events)

    # Step 5: Export to .ics format
    ics_res = client.get(f"/api/v1/events/export/ics?course=CS 18000")
    assert ics_res.status_code == 200
    assert "BEGIN:VCALENDAR" in ics_res.text
    assert "CS 18000" in ics_res.text
    assert "SUMMARY:[CS 18000]" in ics_res.text

    # Step 6: Test deduplication against redundant uploads
    dedup_res = client.post("/api/v1/events/deduplicate")
    assert dedup_res.status_code == 200
    dedup_data = dedup_res.json()
    assert dedup_data["total_events_after"] <= dedup_data["total_events_before"]

    # Step 7: Check document status query
    status_res = client.get(f"/api/v1/pipeline/{doc_id}/status")
    assert status_res.status_code == 200
    assert status_res.json()["status"] == "completed"

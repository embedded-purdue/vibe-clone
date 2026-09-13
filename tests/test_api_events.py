from fastapi.testclient import TestClient


def test_create_and_filter_events(client: TestClient):
    # Create event 1
    ev1 = {
        "title": "CS 18000 Homework 1",
        "type": "assignment",
        "date": "2026-09-18",
        "time": "23:59",
        "course": "CS 18000",
        "confidence": 0.95,
        "weight": "normal",
    }
    # Create event 2
    ev2 = {
        "title": "MATH 26100 Exam 1",
        "type": "exam",
        "date": "2026-10-02",
        "time": "18:00",
        "course": "MATH 26100",
        "confidence": 0.98,
        "weight": "critical",
    }

    res1 = client.post("/api/v1/events", json=ev1)
    assert res1.status_code == 201
    event1_id = res1.json()["id"]

    res2 = client.post("/api/v1/events", json=ev2)
    assert res2.status_code == 201

    # Filter by course
    cs_res = client.get("/api/v1/events?course=CS 18000")
    assert cs_res.status_code == 200
    assert len(cs_res.json()) == 1
    assert cs_res.json()[0]["title"] == "CS 18000 Homework 1"

    # Filter by type
    exam_res = client.get("/api/v1/events?event_type=exam")
    assert exam_res.status_code == 200
    assert len(exam_res.json()) == 1
    assert exam_res.json()[0]["course"] == "MATH 26100"

    # Toggle complete
    comp_res = client.patch(f"/api/v1/events/{event1_id}/complete?completed=true")
    assert comp_res.status_code == 200
    assert comp_res.json()["is_completed"] is True


def test_export_ics_calendar(client: TestClient):
    ev = {
        "title": "Midterm 1",
        "type": "exam",
        "date": "2026-10-05",
        "time": "19:00",
        "course": "CS 18000",
        "location": "Elliott Hall",
    }
    client.post("/api/v1/events", json=ev)

    response = client.get("/api/v1/events/export/ics?course=CS 18000")
    assert response.status_code == 200
    assert "text/calendar" in response.headers["content-type"]
    assert "BEGIN:VCALENDAR" in response.text
    assert "[CS 18000] Midterm 1" in response.text


def test_non_time_specific_reminders_api(client: TestClient, sample_txt_file):
    filename, content, mime = sample_txt_file
    files = {"file": (filename, content, mime)}
    pipe_res = client.post("/api/v1/pipeline/process", files=files)
    assert pipe_res.status_code == 200

    rem_res = client.get("/api/v1/reminders")
    assert rem_res.status_code == 200
    reminders = rem_res.json()
    assert len(reminders) >= 1
    assert any("grading" in r["category"].lower() or "policy" in r["category"].lower() for r in reminders)

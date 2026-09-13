from fastapi.testclient import TestClient


def test_one_shot_pipeline_endpoint(client: TestClient, sample_txt_file):
    filename, content, mime = sample_txt_file
    files = {"file": (filename, content, mime)}

    response = client.post("/api/v1/pipeline/process", files=files)
    assert response.status_code == 200
    data = response.json()

    assert data["success"] is True
    assert data["document_id"] is not None
    assert data["status"] == "completed"
    assert data["course"]["code"] == "CS 18000"
    assert data["events_count"] >= 3
    assert data["reminders_count"] >= 1
    assert data["total_duration_sec"] > 0
    assert len(data["step_metrics"]) == 4

    # Verify status query endpoint
    doc_id = data["document_id"]
    status_res = client.get(f"/api/v1/pipeline/{doc_id}/status")
    assert status_res.status_code == 200
    status_data = status_res.json()
    assert status_data["status"] == "completed"
    assert status_data["is_extracted"] is True
    assert status_data["events_count"] == data["events_count"]


def test_prompt_alias_pipeline_endpoint(client: TestClient, sample_pdf_file):
    filename, content, mime = sample_pdf_file
    files = {"file": (filename, content, mime)}

    # Tests POST /api/documents/analyze as requested in prompt
    response = client.post("/api/documents/analyze", files=files)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert len(data["events"]) > 0

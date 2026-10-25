import io
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock
from urllib.request import Request, urlopen
from wsgiref.simple_server import make_server, WSGIRequestHandler

from calendar_api.app import Application, MAX_BODY
from calendar_api.pipeline import ApiError, Document, Event, Pipeline, TextParser, DemoReader, Deduplicator, validate_events
from calendar_api.storage import Repository

TOKEN = "a" * 40
OTHER = "b" * 40


def multipart(content=b"Homework 3: 2026-09-18 23:59 @ Brightspace", mime="text/plain", timezone="UTC"):
    return (b'--test-boundary\r\nContent-Disposition: form-data; name="file"; filename="syllabus.txt"\r\nContent-Type: ' + mime.encode() + b'\r\n\r\n' + content + b'\r\n--test-boundary\r\nContent-Disposition: form-data; name="timezone"\r\n\r\n' + timezone.encode() + b'\r\n--test-boundary--\r\n')


class PipelineTests(unittest.TestCase):
    def test_adapter_order_and_data_flow(self):
        calls = []
        document = Document("x.txt", "text/plain", b"input")
        event = Event("Homework", "assignment", "2026-09-18")
        parser, reader, organizer = Mock(), Mock(), Mock()
        parser.parse.side_effect = lambda value: calls.append(("parse", value)) or "parsed"
        reader.extract.side_effect = lambda value: calls.append(("read", value)) or [event]
        organizer.organize.side_effect = lambda value: calls.append(("organize", value)) or [event]
        result = Pipeline(parser, reader, organizer).analyze(document)
        self.assertEqual(calls, [("parse", document), ("read", "parsed"), ("organize", [event])])
        self.assertEqual(result[0]["date"], "2026-09-18")

    def test_all_stages_fail_safely(self):
        for stage in range(3):
            for failure, code in [(RuntimeError("secret"), "pipeline_failed"), (TimeoutError(), "pipeline_timeout")]:
                with self.subTest(stage=stage, code=code):
                    parser, reader, organizer = Mock(), Mock(), Mock()
                    parser.parse.return_value = "text"
                    reader.extract.return_value = [Event("Exam", "exam")]
                    organizer.organize.return_value = [Event("Exam", "exam")]
                    [parser.parse, reader.extract, organizer.organize][stage].side_effect = failure
                    with self.assertRaises(ApiError) as caught:
                        Pipeline(parser, reader, organizer).analyze(Document("a", "text/plain", b"a"))
                    self.assertEqual(caught.exception.code, code)
                    self.assertNotIn("secret", caught.exception.message)

    def test_invalid_event_contract(self):
        for event in [Event("", "exam"), Event("a", "invalid"), Event("a", "exam", "2026-02-30"), Event("a", "exam", None, "12:00"), Event("a", "exam", "2026-01-01", "24:00"), Event("a", "exam", importance="urgent")]:
            with self.subTest(event=event), self.assertRaises(ValueError):
                validate_events([event])

    def test_dedupe_keeps_highest_importance_and_different_dates(self):
        result = Deduplicator().organize([Event("Homework", "assignment", "2026-09-18"), Event(" homework ", "assignment", "2026-09-18", importance="high"), Event("Homework", "assignment", "2026-09-19")])
        self.assertEqual(len(result), 2)
        self.assertEqual(result[0].importance, "high")

    def test_no_dates_are_invented(self):
        result = DemoReader().extract("Homework due next Friday\nReminder: Read the book")
        self.assertEqual(result, [Event("Read the book", "reminder")])


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repo = Repository(str(Path(self.temp.name) / "test.sqlite3"))
        self.app = Application(self.repo, {TOKEN: "alice", OTHER: "bob"})

    def request(self, method="POST", path="/api/documents/analyze", body=None, token=TOKEN, **overrides):
        body = multipart() if body is None else body
        environ = {"REQUEST_METHOD": method, "PATH_INFO": path, "CONTENT_TYPE": "multipart/form-data; boundary=test-boundary", "CONTENT_LENGTH": str(len(body)), "wsgi.input": io.BytesIO(body), "HTTP_AUTHORIZATION": f"Bearer {token}"}
        environ.update(overrides)
        captured = {}
        def start(status, headers):
            captured.update(status=int(status.split()[0]), headers=dict(headers))
        raw = b"".join(self.app(environ, start))
        return captured["status"], json.loads(raw), captured["headers"]

    def test_health_without_token(self):
        self.assertEqual(self.request("GET", "/health", token="")[0], 200)

    def test_authentication(self):
        status, result, headers = self.request(token="wrong")
        self.assertEqual(status, 401)
        self.assertEqual(headers["WWW-Authenticate"], "Bearer")
        self.assertEqual(result["error"]["request_id"], headers["X-Request-ID"])

    def test_fail_closed_configuration(self):
        for tokens in [{}, {"short": "user"}, {TOKEN: ""}]:
            with self.assertRaises(ValueError):
                Application(self.repo, tokens)

    def test_upload_retrieve_and_restart(self):
        status, result, headers = self.request()
        self.assertEqual(status, 200)
        self.assertEqual(result["events"][0]["title"], "Homework 3")
        self.assertEqual(result["events"][0]["time"], "23:59")
        self.assertEqual(result["events"][0]["location"], "Brightspace")
        self.app = Application(Repository(self.repo.path), {TOKEN: "alice"})
        self.assertEqual(self.request("GET", "/api/documents/" + result["document_id"])[1], result)
        self.assertEqual(headers["Cache-Control"], "no-store")

    def test_tenant_isolation(self):
        result = self.request()[1]
        self.assertEqual(self.request("GET", "/api/documents/" + result["document_id"], token=OTHER)[0], 404)
        other = self.request(token=OTHER)[1]
        self.assertNotEqual(result["document_id"], other["document_id"])

    def test_idempotent_repeated_upload(self):
        first = self.request()[1]
        self.app.pipeline = Mock()
        second = self.request()[1]
        self.assertEqual(first, second)
        self.app.pipeline.analyze.assert_not_called()

    def test_size_limit_checked_before_read(self):
        stream = Mock()
        self.assertEqual(self.request(CONTENT_LENGTH=str(MAX_BODY + 1), **{"wsgi.input": stream})[0], 413)
        stream.read.assert_not_called()

    def test_invalid_length_and_truncation(self):
        for length, expected in [("", 411), ("no", 411), ("-1", 400), ("9999", 400)]:
            with self.subTest(length=length):
                self.assertEqual(self.request(CONTENT_LENGTH=length)[0], expected)

    def test_wrong_request_media_type(self):
        self.assertEqual(self.request(CONTENT_TYPE="application/json")[0], 415)

    def test_malformed_multipart(self):
        self.assertEqual(self.request(body=b"not multipart")[0], 400)

    def test_missing_file(self):
        body = multipart().replace(b'name="file"', b'name="unknown"')
        self.assertEqual(self.request(body=body)[0], 400)

    def test_duplicate_file_field(self):
        body = multipart().replace(b'name="timezone"', b'name="file"')
        self.assertEqual(self.request(body=body)[0], 400)

    def test_invalid_timezone(self):
        self.assertEqual(self.request(body=multipart(timezone="Not/AZone"))[0], 422)

    def test_unsupported_document(self):
        self.assertEqual(self.request(body=multipart(b"%PDF-fake", "application/pdf"))[0], 415)

    def test_invalid_document_content(self):
        for content in [b"", b"   ", b"\xff", b"abc\x00", b"Exam: 2026-02-30", b"Exam: 2026-09-18 25:00"]:
            with self.subTest(content=content):
                self.assertEqual(self.request(body=multipart(content))[0], 422)

    def test_pipeline_failure_does_not_save(self):
        reader = Mock()
        reader.extract.side_effect = RuntimeError("private document text")
        self.app.pipeline = Pipeline(TextParser(), reader, Deduplicator())
        status, result, _ = self.request()
        self.assertEqual(status, 502)
        self.assertNotIn("private", json.dumps(result))
        with self.repo.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM documents").fetchone()[0], 0)

    def test_invalid_adapter_output(self):
        reader = Mock()
        reader.extract.return_value = [{"title": "wrong contract"}]
        self.app.pipeline = Pipeline(TextParser(), reader, Deduplicator())
        self.assertEqual(self.request()[0], 502)

    def test_internal_failure_is_sanitized(self):
        self.repo.find = Mock(side_effect=RuntimeError("password"))
        status, result, _ = self.request()
        self.assertEqual(status, 500)
        self.assertNotIn("password", json.dumps(result))

    def test_method_and_route_errors(self):
        self.assertEqual(self.request("GET")[0], 405)
        self.assertEqual(self.request("GET", "/api/missing")[0], 404)

    def test_logs_contain_no_document_or_token(self):
        with self.assertLogs("calendar_api", level="INFO") as logs:
            self.request()
        self.assertNotIn(TOKEN, str(logs.output))
        self.assertNotIn("Homework", str(logs.output))
        self.assertIn("request_id", str(logs.output))

    def test_real_http_document_end_to_end(self):
        class Quiet(WSGIRequestHandler):
            def log_message(self, *args):
                pass
        server = make_server("127.0.0.1", 0, self.app, handler_class=Quiet)
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            syllabus = (Path(__file__).resolve().parents[1] / "examples" / "syllabus.txt").read_bytes()
            root = f"http://127.0.0.1:{server.server_port}"
            request = Request(root + "/api/documents/analyze", data=multipart(syllabus), headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "multipart/form-data; boundary=test-boundary"})
            with urlopen(request, timeout=5) as response:
                result = json.load(response)
                self.assertEqual(response.status, 200)
            self.assertEqual(len(result["events"]), 3)
            self.assertEqual(result["events"][1]["importance"], "high")
            self.assertIsNone(result["events"][2]["date"])
            with urlopen(Request(root + "/api/documents/" + result["document_id"], headers={"Authorization": f"Bearer {TOKEN}"}), timeout=5) as response:
                self.assertEqual(json.load(response), result)
        finally:
            server.shutdown()
            worker.join(timeout=5)
            server.server_close()


if __name__ == "__main__":
    unittest.main()

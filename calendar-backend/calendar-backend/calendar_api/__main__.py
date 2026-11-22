import json
import logging
import os
from wsgiref.simple_server import make_server, WSGIRequestHandler
from .app import Application
from .storage import Repository


class QuietHandler(WSGIRequestHandler):
    def log_message(self, format, *args):
        pass  # Application emits structured logs without request URLs.


def main():
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    try:
        tokens = json.loads(os.environ.get("CALENDAR_API_TOKENS", "{}"))
        app = Application(Repository(os.environ.get("CALENDAR_DB", "calendar.sqlite3")), tokens)
    except (ValueError, AttributeError) as error:
        raise SystemExit("Set CALENDAR_API_TOKENS to a JSON object mapping strong tokens to user IDs.") from error
    with make_server("127.0.0.1", int(os.environ.get("PORT", "8000")), app, handler_class=QuietHandler) as server:
        print(f"Calendar API listening on http://127.0.0.1:{server.server_port} (development server)")
        server.serve_forever()


if __name__ == "__main__":
    main()

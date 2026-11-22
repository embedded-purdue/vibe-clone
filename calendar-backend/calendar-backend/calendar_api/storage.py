"""Atomic, tenant-scoped SQLite persistence; raw uploads are not retained."""
import json
import sqlite3
from contextlib import contextmanager
from uuid import uuid4


class Repository:
    def __init__(self, path: str):
        self.path = path
        with self.connect() as db:
            db.execute("CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, owner TEXT NOT NULL, digest TEXT NOT NULL, result TEXT NOT NULL, UNIQUE(owner, digest))")

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=10)
        try:
            with db:
                yield db
        finally:
            db.close()

    def get(self, owner: str, document_id: str):
        with self.connect() as db:
            row = db.execute("SELECT result FROM documents WHERE owner=? AND id=?", (owner, document_id)).fetchone()
            return json.loads(row[0]) if row else None

    def find(self, owner: str, digest: str):
        with self.connect() as db:
            row = db.execute("SELECT result FROM documents WHERE owner=? AND digest=?", (owner, digest)).fetchone()
            return json.loads(row[0]) if row else None

    def save(self, owner: str, digest: str, events: list[dict], timezone: str):
        result = {"document_id": str(uuid4()), "timezone": timezone, "events": events}
        with self.connect() as db:
            db.execute("INSERT OR IGNORE INTO documents VALUES (?, ?, ?, ?)", (result["document_id"], owner, digest, json.dumps(result)))
            row = db.execute("SELECT result FROM documents WHERE owner=? AND digest=?", (owner, digest)).fetchone()
            return json.loads(row[0])

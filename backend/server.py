"""Serve Pitstop and its API locally with one shared SQLite database."""

import argparse
import json
import logging
import os
import sqlite3
import time
from contextlib import closing
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from lambda_function import ApiError, REPORT_LIMIT, REQUEST_LIMIT, dispatch

BACKEND = Path(__file__).resolve().parent
ROOT = BACKEND.parent
LOGGER = logging.getLogger(__name__)


def load_local_env():
    env_file = BACKEND / ".env.local"
    if not env_file.exists():
        return
    for line in env_file.read_text().splitlines():
        key, separator, value = line.strip().partition("=")
        if separator and key and not key.startswith("#"):
            os.environ.setdefault(key, value.strip().strip('"').strip("'"))


class SqliteStore:
    def __init__(self, path):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self.connect()) as db:
            db.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS reports (
                    id TEXT PRIMARY KEY,
                    place_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    ttl INTEGER,
                    payload TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS report_place_time
                    ON reports (place_id, created_at DESC, id DESC);
                CREATE INDEX IF NOT EXISTS report_expiry ON reports (ttl);
                CREATE TABLE IF NOT EXISTS rate_buckets (
                    key TEXT PRIMARY KEY,
                    hits INTEGER NOT NULL,
                    ttl INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS rate_expiry ON rate_buckets (ttl);
            """)

    def connect(self):
        return sqlite3.connect(self.path, timeout=5)

    def reports(self, place_ids, now):
        output = []
        with closing(self.connect()) as db, db:
            db.execute("DELETE FROM reports WHERE ttl <= ?", (now,))
            for place_id in place_ids:
                rows = db.execute("""
                    SELECT payload FROM reports WHERE place_id = ?
                        AND (ttl IS NULL OR ttl > ?)
                    ORDER BY created_at DESC, id DESC LIMIT ?
                """, (place_id, now, REPORT_LIMIT))
                output.extend(json.loads(row[0]) for row in rows)
        return output

    def restroom_reviews(self, place_id):
        with closing(self.connect()) as db:
            rows = db.execute("""
                SELECT payload FROM reports
                WHERE place_id = ? AND json_extract(payload, '$.category') = 'restroom'
                ORDER BY created_at DESC, id DESC
            """, (place_id,))
            for (payload,) in rows:
                yield json.loads(payload)

    def write_report(self, report, expiry):
        with closing(self.connect()) as db, db:
            db.execute("""
                INSERT INTO reports (id, place_id, created_at, ttl, payload)
                VALUES (?, ?, ?, ?, ?)
            """, (report["id"], report["placeId"], report["createdAt"], expiry, json.dumps(report)))

    def reserve(self, key, limit, expiry):
        with closing(self.connect()) as db, db:
            db.execute("DELETE FROM rate_buckets WHERE ttl <= ?", (int(time.time()),))
            result = db.execute("""
                INSERT INTO rate_buckets (key, hits, ttl) VALUES (?, 1, ?)
                ON CONFLICT (key) DO UPDATE SET hits = hits + 1 WHERE hits < ?
            """, (key, expiry, limit))
            return result.rowcount == 1


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.request_url.path.startswith("/api/"):
            self.handle_api()
        else:
            super().do_GET()

    def do_POST(self):
        self.handle_api()

    @property
    def request_url(self):
        return urlsplit(self.path)

    def list_directory(self, path):
        self.send_error(HTTPStatus.NOT_FOUND)
        return None

    def log_message(self, format, *args):
        # The default HTTP server logger records the requester's IP and URL.
        return

    def handle_api(self):
        retry_after = None
        try:
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                raise ApiError(400, "Invalid request size.") from None
            if not 0 <= length <= REQUEST_LIMIT:
                raise ApiError(413, "Request body is too large.")
            body = self.rfile.read(length) if length else b""
            status, result = dispatch(
                self.command, self.request_url.path, self.request_url.query, body,
                self.client_address[0], self.server.store, self.server.salt, self.server.model_mode,
            )
        except ApiError as error:
            status, result = error.status, {"error": str(error)}
            retry_after = error.retry_after
        except Exception as error:
            LOGGER.error("API request failed (%s)", type(error).__name__)
            status, result = 503, {"error": "The service is temporarily unavailable."}
        encoded = json.dumps(result).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(encoded)))
        if retry_after is not None:
            self.send_header("Retry-After", str(retry_after))
        self.end_headers()
        self.wfile.write(encoded)


def local_salt(path):
    configured = os.getenv("RATE_LIMIT_SALT")
    if configured:
        return configured
    # A stable, owner-readable secret keeps local rate limits consistent after a restart.
    salt_file = path.with_suffix(".rate-salt")
    try:
        file_descriptor = os.open(salt_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return salt_file.read_text()
    with os.fdopen(file_descriptor, "w") as output:
        salt = os.urandom(32).hex()
        output.write(salt)
    return salt


def main():
    load_local_env()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--db", type=Path, default=ROOT / ".local" / "pitstop.sqlite3")
    parser.add_argument("--disable-bedrock", action="store_true")
    args = parser.parse_args()
    frontend = ROOT / "frontend"
    if (frontend / "dist" / "index.html").exists():
        frontend = frontend / "dist"
    handler = partial(Handler, directory=frontend)
    with ThreadingHTTPServer((args.host, args.port), handler) as server:
        server.store = SqliteStore(args.db)
        server.salt = local_salt(args.db)
        server.model_mode = "disabled" if (
            args.disable_bedrock or os.getenv("PITSTOP_DISABLE_BEDROCK") == "1"
            or not os.getenv("AWS_BEARER_TOKEN_BEDROCK")
        ) else "local"
        LOGGER.info("Pitstop serving at http://%s:%s", args.host, server.server_port)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

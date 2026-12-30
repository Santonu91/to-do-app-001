import json
import mimetypes
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

HOST = "0.0.0.0"
PORT = int(os.environ.get("PORT", "3001"))
ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
STATE_FILE = DATA_DIR / "server-state.json"
STATE_LOCK = threading.Lock()
EVENT_CLIENTS = set()

DATA_DIR.mkdir(parents=True, exist_ok=True)
if not STATE_FILE.exists():
    STATE_FILE.write_text(json.dumps({
        "version": 1,
        "tasks": [],
        "taskOrder": [],
        "orderUpdatedAt": 0,
        "tombstones": {},
        "theme": "light"
    }), encoding="utf-8")

STATE = json.loads(STATE_FILE.read_text(encoding="utf-8"))


def broadcast():
    payload = f"data: {json.dumps(STATE, ensure_ascii=False)}\n\n".encode("utf-8")
    disconnected = []
    for client in list(EVENT_CLIENTS):
        try:
            client.wfile.write(payload)
            client.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            disconnected.append(client)
    for client in disconnected:
        EVENT_CLIENTS.discard(client)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def send_json(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path

        if path == "/api/tasks":
            with STATE_LOCK:
                self.send_json(200, STATE)
            return

        if path == "/api/events":
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "keep-alive")
            self.end_headers()
            self.wfile.write(b": connected\n\n")
            self.wfile.flush()
            EVENT_CLIENTS.add(self)
            try:
                while True:
                    threading.Event().wait(30)
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                EVENT_CLIENTS.discard(self)
            return

        if path == "/":
            path = "/index.html"

        file_path = (ROOT / path.lstrip("/")).resolve()
        if ROOT not in file_path.parents and file_path != ROOT:
            self.send_json(403, {"error": "Forbidden"})
            return

        if not file_path.is_file():
            self.send_json(404, {"error": "Not found"})
            return

        content = file_path.read_bytes()
        content_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def do_PUT(self):
        if urlparse(self.path).path != "/api/tasks":
            self.send_json(404, {"error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            incoming = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(incoming.get("tasks"), list):
                raise ValueError("Invalid task state")

            with STATE_LOCK:
                STATE.clear()
                STATE.update({
                    "version": 1,
                    "updatedAt": int(__import__("time").time() * 1000),
                    "tasks": incoming["tasks"],
                    "taskOrder": incoming.get("taskOrder", [task["id"] for task in incoming["tasks"]]),
                    "orderUpdatedAt": incoming.get("orderUpdatedAt", 0),
                    "tombstones": incoming.get("tombstones", {}),
                    "theme": "dark" if incoming.get("theme") == "dark" else "light"
                })
                STATE_FILE.write_text(json.dumps(STATE, ensure_ascii=False, indent=2), encoding="utf-8")
                broadcast()
                result = dict(STATE)

            self.send_json(200, result)
        except (json.JSONDecodeError, ValueError):
            self.send_json(400, {"error": "Invalid task state"})

    def log_message(self, format, *args):
        print("%s - %s" % (self.address_string(), format % args))


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Mindful Tasks Python server is running at http://localhost:{PORT}")
    print("Open http://<your-laptop-ip>:3001 from devices on the same Wi-Fi.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server.")
        server.server_close()

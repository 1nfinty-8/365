"""Loopback-only HTTP harness. Model and notification transports are fixed test doubles."""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import re
import tempfile
import time

from jobs import Jobs

ROUTE = re.compile(r"^/jobs/([a-zA-Z0-9_-]{1,80})(?:/(cancel|retry))?$")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, code, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def dispatch(self):
        match = ROUTE.fullmatch(self.path)
        if not match:
            return self.reply(404, {})
        key, action = match.groups()
        jobs = self.server.jobs
        if self.command == "PUT" and not action:
            # The harness accepts only built-in fixture content.
            if int(self.headers.get("Content-Length", 0)):
                return self.reply(400, {"error": "fixture-only"})
            jobs.submit(key, "合成消息", True)
        elif self.command == "POST" and action == "cancel":
            jobs.cancel(key)
        elif self.command == "POST" and action == "retry":
            jobs.retry(key)
        elif self.command != "GET" or action:
            return self.reply(405, {})
        row = jobs.status(key)
        if row and row["state"] == "complete":
            result = jobs.db.execute("SELECT id,body FROM messages WHERE id=?", (key,)).fetchone()
            row["result"] = dict(result)
        return self.reply(200 if row else 404, row or {})

    do_GET = do_POST = do_PUT = dispatch


class Worker(HTTPServer):
    def service_actions(self):
        now = int(time.time())
        self.jobs.expire(now)
        self.jobs.tick(now, self.preferences,
                       lambda matter: {"openMatter":matter, "lastContact":0},
                       self.fixture_decision)
        job = self.jobs.db.execute("SELECT id FROM jobs WHERE state='waiting' ORDER BY rowid LIMIT 1").fetchone()
        if job and self.jobs.claim(job[0]):
            self.jobs.finish(job[0], "模拟后台已完成")
        notification = self.jobs.db.execute("SELECT id FROM notifications WHERE state='waiting' AND next_at<=? LIMIT 1",(int(time.time()),)).fetchone()
        if notification:
            self.jobs.notify(notification[0], self.sent.append, {"notifications": True})


def serve(database, port=0):
    server = Worker(("127.0.0.1", port), Handler)
    server.jobs = Jobs(database)
    server.jobs.recover()
    server.sent = []
    server.preferences = dict(enabled=False,paused=False,zone="UTC",quiet=(22,7),
                              frequency="natural",notifications=False)
    server.fixture_decision = lambda context: {"action":"skip"}
    return server


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory, serve(Path(directory) / "synthetic.db") as server:
        print("Fixture server http://127.0.0.1:" + str(server.server_port), flush=True)
        server.serve_forever()

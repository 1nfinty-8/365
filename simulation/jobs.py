"""Offline SQLite contract simulation. Both adapters are synthetic and perform no I/O."""
import json
import sqlite3
import time
from datetime import datetime
from zoneinfo import ZoneInfo


class Jobs:
    def __init__(self, path):
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS opportunities(
              id TEXT PRIMARY KEY, due INTEGER NOT NULL, matter TEXT, resolved INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS calls(at INTEGER NOT NULL, success INTEGER);
            CREATE TABLE IF NOT EXISTS reviews(
              event TEXT PRIMARY KEY, state TEXT NOT NULL, next_at INTEGER NOT NULL, matter_id TEXT);
            CREATE TABLE IF NOT EXISTS jobs(
              id TEXT PRIMARY KEY, body TEXT NOT NULL, state TEXT NOT NULL,
              attempts INTEGER NOT NULL DEFAULT 0, bell INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY, state TEXT NOT NULL);
        """)

        for table, column, definition in [
                ("jobs","deadline","INTEGER"),
                ("notifications","attempts","INTEGER NOT NULL DEFAULT 0"),
                ("notifications","next_at","INTEGER NOT NULL DEFAULT 0")]:
            if column not in {row[1] for row in self.db.execute(f"PRAGMA table_info({table})")}:
                self.db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")

    def expire(self, now):
        with self.db:
            self.db.execute("UPDATE jobs SET state='unknown' WHERE state='generating' AND deadline<=?",(now,))

    def schedule(self, event_id, due, matter_id=None):
        with self.db:
            self.db.execute("""INSERT INTO opportunities(id,due,matter) VALUES (?,?,?)
                ON CONFLICT(id) DO UPDATE SET due=excluded.due,matter=excluded.matter""",
                (event_id, due, matter_id))

    def resolve(self, matter_id):
        with self.db:
            self.db.execute("UPDATE opportunities SET resolved=1 WHERE matter=?", (matter_id,))

    def tick(self, now, settings, project, decide):
        """A host timer calls tick. Projection reads daily records without reinforcement."""
        if settings["paused"] or not settings["enabled"]:
            return "skip"
        row = self.db.execute("""SELECT * FROM opportunities WHERE due<=? AND resolved=0
            ORDER BY due,id LIMIT 1""", (now,)).fetchone()
        if not row:
            return "idle"
        event = {**project(row["matter"]), "now":now, "id":row["id"], "matterId":row["matter"]}
        result = heartbeat(self,event,settings,decide)
        with self.db:
            review = self.db.execute("SELECT * FROM reviews WHERE event=?", ("heartbeat/"+row["id"],)).fetchone()
            if review and review["state"] == "later":
                self.db.execute("UPDATE opportunities SET due=? WHERE id=?", (review["next_at"],row["id"]))
            elif review:
                self.db.execute("UPDATE opportunities SET resolved=1 WHERE id=?", (row["id"],))
            else:
                self.db.execute("UPDATE opportunities SET due=? WHERE id=?", (now+900,row["id"]))
        return result

    def submit(self, key, body, bell=False):
        if not key or not body:
            raise ValueError("missing request")
        with self.db:
            self.db.execute("INSERT OR IGNORE INTO jobs(id,body,state,attempts,bell) VALUES (?,?,'waiting',0,?)", (key, body, bell))
            row = self.status(key)
            if (row["body"], row["bell"]) != (body, bell):
                raise ValueError("idempotency key reused for different request")
            return row

    def status(self, key):
        row = self.db.execute("SELECT * FROM jobs WHERE id=?", (key,)).fetchone()
        return dict(row) if row else None

    def claim(self, key, timeout=120):
        with self.db:
            return self.db.execute("""UPDATE jobs SET state='generating', attempts=attempts+1, deadline=?
                WHERE id=? AND state='waiting' AND attempts<3
                AND NOT EXISTS(SELECT 1 FROM jobs WHERE state='generating')""", (int(time.time())+timeout,key)).rowcount == 1

    def finish(self, key, text):
        with self.db:
            if not self.db.execute("UPDATE jobs SET state='complete' WHERE id=? AND state='generating'", (key,)).rowcount:
                return False
            self.db.execute("INSERT INTO messages VALUES (?,?)", (key, text))
            if self.status(key)["bell"]:
                self.db.execute("INSERT INTO notifications(id,state) VALUES (?,'waiting')", (key,))
            return True

    def fail(self, key, ambiguous=False):
        with self.db:
            self.db.execute("""UPDATE jobs SET state=? WHERE id=? AND state='generating'""",
                            ("unknown" if ambiguous else "failed", key))

    def retry(self, key):
        with self.db:
            return self.db.execute("UPDATE jobs SET state='waiting' WHERE id=? AND state='failed' AND attempts<3", (key,)).rowcount

    def cancel(self, key):
        with self.db:
            return self.db.execute("UPDATE jobs SET state='cancelled' WHERE id=? AND state IN ('waiting','generating','failed')", (key,)).rowcount

    def recover(self):
        # With one worker, a surviving in-flight request may already have been billed.
        with self.db:
            self.db.execute("UPDATE jobs SET state='unknown' WHERE state='generating'")
            self.db.execute("UPDATE notifications SET state='unknown' WHERE state='sending'")
            self.db.execute("UPDATE reviews SET state='unknown' WHERE state='reviewing'")

    def notify(self, key, fake_adapter, settings):
        if not settings.get("notifications") or settings.get("paused"):
            return False
        now = int(time.time())
        if "quiet" in settings:
            hour = datetime.fromtimestamp(now,ZoneInfo(settings["zone"])).hour
            start,end = settings["quiet"]
            if (start <= hour < end if start <= end else hour >= start or hour < end):
                return False
        with self.db:
            if not self.db.execute("""UPDATE notifications SET state='sending',attempts=attempts+1
                WHERE id=? AND state='waiting' AND next_at<=? AND attempts<3""",(key,now)).rowcount:
                return False
        payload = {"id": key, "route": "chat", "messageId": key}
        if settings.get("show_content"):
            payload["body"] = self.db.execute("SELECT body FROM messages WHERE id=?", (key,)).fetchone()[0]
        try:
            fake_adapter(payload)
        except TimeoutError:
            state = "unknown"
        except ConnectionRefusedError:
            state = "waiting"
        else:
            state = "sent"
        with self.db:
            self.db.execute("""UPDATE notifications SET state=CASE WHEN ?='waiting' AND attempts>=3 THEN 'failed' ELSE ? END,
                next_at=? WHERE id=?""", (state,state,now+30,key))
        return state == "sent"


def heartbeat(store, event, settings, decide):
    """Caller supplies a read-only daily-scene projection and a simulated decision."""
    now = event["now"]
    local = datetime.fromtimestamp(now, ZoneInfo(settings["zone"])).hour
    start, end = settings["quiet"]
    quiet = start <= local < end if start <= end else local >= start or local < end
    recent = store.db.execute("SELECT count(*) FROM calls WHERE at>?", (now-86400,)).fetchone()[0]
    failed = store.db.execute("SELECT count(*) FROM calls WHERE success=0 AND at>?", (now-900,)).fetchone()[0]
    cooldown = settings.get("cooldown", {"quiet":21600,"natural":10800,"often":3600}.get(settings.get("frequency"),10800))
    if (failed >= 3 or settings.get("dailyCalls") is not None and recent >= settings["dailyCalls"]
            or not settings["enabled"] or settings["paused"] or quiet or event.get("resolved")
            or now < event.get("nextReview", 0) or now - event["lastContact"] < cooldown
            or settings.get("budgetRemaining", 1) <= 0):
        return "skip"
    key = "heartbeat/" + event["id"]
    if store.status(key):
        return "existing"
    with store.db:
        claim = store.db.execute("""INSERT INTO reviews VALUES (?,'reviewing',0,?)
            ON CONFLICT(event) DO UPDATE SET state='reviewing'
            WHERE reviews.state='later' AND reviews.next_at<=?""", (key, event.get("matterId"), now))
        if not claim.rowcount:
            return "existing"
    allowed = {k: event[k] for k in ("now", "dailySummary", "openMatter", "lastContact") if k in event}
    allowed["zone"] = settings["zone"]
    try:
        with store.db:
            call = store.db.execute("INSERT INTO calls(at,success) VALUES (?,NULL)", (now,)).lastrowid
        decision = decide(allowed)
        action = decision["action"]
        if action not in ("skip", "later", "message"):
            raise ValueError("unsupported action")
        next_at = int(decision.get("nextReview", 0))
        if action == "later" and next_at <= now:
            raise ValueError("next review must be in the future")
        if action == "message":
            store.submit(key, decision["text"], bool(settings["notifications"] and decision.get("ring_bell")))
        with store.db:
            store.db.execute("UPDATE calls SET success=1 WHERE rowid=?", (call,))
            store.db.execute("UPDATE reviews SET state=?,next_at=? WHERE event=?", (action, next_at, key))
        return action
    except Exception:
        with store.db:
            store.db.execute("UPDATE calls SET success=0 WHERE at=? AND success IS NULL",(now,))
            store.db.execute("UPDATE reviews SET state='failed' WHERE event=?", (key,))
        raise



def demonstration():
    store = Jobs(":memory:")
    key = "synthetic-demo"
    steps = [store.submit(key, "合成提问", True)["state"]]
    store.claim(key)
    steps.append(store.status(key)["state"])
    store.finish(key, "合成回复")
    steps.append(store.status(key)["state"])
    sent = []
    for _ in range(2):
        store.notify(key, sent.append, {"notifications": True})
    return {"states": steps, "messages": store.db.execute("SELECT count(*) FROM messages").fetchone()[0], "mockNotifications": sent}


if __name__ == "__main__":
    print(json.dumps(demonstration(), ensure_ascii=False))

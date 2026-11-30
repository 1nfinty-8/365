import tempfile
import unittest
from pathlib import Path
from jobs import Jobs, demonstration, heartbeat


class Contracts(unittest.TestCase):
    def test_duplicate_and_ambiguous_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "fixture.db"
            store = Jobs(path)
            store.submit("one", "fixture")
            store.submit("one", "fixture")
            with self.assertRaises(ValueError):
                store.submit("one", "changed")
            self.assertTrue(store.claim("one"))
            store.db.close()
            store = Jobs(path)
            store.recover()
            self.assertEqual(store.status("one")["state"], "unknown")
            self.assertFalse(store.retry("one"))

    def test_cancel_and_retry_cap(self):
        store = Jobs(":memory:")
        store.submit("one", "fixture")
        for attempt in range(3):
            self.assertTrue(store.claim("one"))
            store.fail("one")
            self.assertEqual(bool(store.retry("one")), attempt < 2)
        store.submit("two", "fixture")
        store.claim("two")
        store.cancel("two")
        self.assertFalse(store.finish("two", "late"))

    def test_saved_before_notification(self):
        result = demonstration()
        self.assertEqual(result["messages"], 1)
        self.assertEqual(len(result["mockNotifications"]), 1)
        self.assertNotIn("body", result["mockNotifications"][0])

    def test_heartbeat(self):
        store = Jobs(":memory:")
        settings = dict(zone="UTC", quiet=(22, 7), enabled=True, paused=False, cooldown=3600, notifications=True)
        event = dict(id="fixture", now=86400+43200,lastContact=0, secret="excluded")
        def model(context):
            self.assertNotIn("secret", context)
            return dict(action="message", text="合成回顾", ring_bell=True)
        self.assertEqual(heartbeat(store,event,settings,model),"message")
        self.assertEqual(heartbeat(store,event,settings,model),"existing")
        self.assertEqual(heartbeat(store,dict(event,now=86401),settings,model),"skip")

    def test_http_worker_recovers_without_open_client(self):
        from threading import Thread
        from urllib.request import Request, urlopen
        from service import serve
        import json
        import queue
        import time
        with tempfile.TemporaryDirectory() as directory:
            ready = queue.Queue()
            def run():
                with serve(Path(directory) / "demo.db") as server:
                    ready.put(server)
                    server.serve_forever(.01)
                    server.jobs.db.close()
            thread = Thread(target=run)
            thread.start()
            server = ready.get(timeout=3)
            try:
                url = f"http://127.0.0.1:{server.server_port}/jobs/client-1"
                for _ in range(2):
                    with urlopen(Request(url, method="PUT"), timeout=2) as response:
                        self.assertEqual(response.status, 200)
                for _ in range(100):
                    with urlopen(url, timeout=2) as response:
                        if json.load(response)["state"] == "complete":
                            break
                    time.sleep(.01)
                else:
                    self.fail("worker did not finish")
                self.assertEqual(len(server.sent),1)
            finally:
                server.shutdown()
                thread.join(3)

    def test_tools_require_grant_and_saved_message(self):
        from tools import dispatch
        store = Jobs(":memory:")
        args = {"messageId": "synthetic"}
        with self.assertRaises(PermissionError):
            dispatch("ring_bell", args, set(), store)
        with self.assertRaises(ValueError):
            dispatch("ring_bell", args, {"ring_bell"}, store)
        store.submit("synthetic", "fixture")
        store.claim("synthetic")
        store.finish("synthetic", "reply")
        for _ in range(2):
            dispatch("ring_bell", args, {"ring_bell"}, store)
        self.assertEqual(store.db.execute("SELECT count(*) FROM notifications").fetchone()[0], 1)

    def test_due_review_and_resolved_matter(self):
        store = Jobs(":memory:")
        settings = dict(zone="UTC",quiet=(22,7),enabled=True,paused=False,frequency="natural",notifications=True,dailyCalls=1)
        now=129600
        store.schedule("follow",now,"memory-id")
        projection=lambda _: {"lastContact":0,"openMatter":"合成事项"}
        self.assertEqual(store.tick(now,settings,projection,lambda _:{"action":"later","nextReview":now+100}),"later")
        self.assertEqual(store.tick(now+1,settings,projection,None),"idle")
        self.assertEqual(store.tick(now+100,settings,projection,None),"skip")
        store.resolve("memory-id")
        self.assertEqual(store.tick(now+3600,settings,projection,None),"idle")

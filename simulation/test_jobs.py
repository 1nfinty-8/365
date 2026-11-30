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

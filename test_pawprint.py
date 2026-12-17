import base64
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from datetime import date,timedelta
import server, care, backup, sync


class Tests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)
        p=patch.multiple(server,DATA_DIR=self.path,DB_PATH=self.path/backup.DB,
                         UPLOAD_DIR=self.path/"uploads",DEMO=False,AUTH_USER="",AUTH_PASSWORD="")
        p.start()
        self.addCleanup(p.stop)
        server.init_db()

    def demo(self):
        server.DEMO=True
        server.DB_PATH.unlink()
        server.init_db()
        return server.get_data()

    def test_google_popup_limits(self):
        event = sync.event(dict(petId="test", due="2027-03-15", title="Test"), {})
        self.assertEqual([r["minutes"] for r in event["reminders"]["overrides"]], [40320,20160,10080])

    def test_blank(self):
        d=server.get_data()
        for field in ("pets","visits","reminders","meds","documents","records","log","care","vaccines","vets"):
            self.assertFalse(d[field])
        self.assertFalse(d["demo"])
        server.post_data("/api/pets",{"name":"Scout"})
        server.init_db()
        self.assertEqual(len(server.get_data()["pets"]),1)

    def test_backup(self):
        self.demo()
        server.UPLOAD_DIR.mkdir()
        (server.UPLOAD_DIR/"test.pdf").write_bytes(b"test")
        (self.path/"login-password").write_text("excluded")
        with server.connect() as db:
            db.execute("INSERT INTO documents(pet_id,name,file_path) VALUES('pip','visit','uploads/test.pdf')")
        dest=self.path/"restore"
        archive=backup.snapshot(self.path)
        backup.restore(archive,dest)
        self.assertEqual((dest/"uploads/test.pdf").read_bytes(),b"test")
        self.assertFalse((dest/"login-password").exists())
        with self.assertRaises(ValueError):
            backup.restore(archive,dest)

    def test_care(self):
        d=self.demo()
        self.assertEqual(d["care"][0]["status"],"Overdue")
        r=d["reminders"][0]
        for step in ["snooze","complete"]:
            server.post_data("/api/care",dict(action=step,id=r["id"],due=r["due"]))
            if step=="snooze":
                self.assertEqual(server.get_data()["care"][0]["status"],"Snoozed")
        self.assertGreater(server.get_data()["reminders"][0]["days"],0)
        with self.assertRaises(ValueError):
            server.post_data("/api/care",dict(action="complete",id=r["id"],due=r["due"]))
        self.assertEqual(care.advance(date(2024,2,29),"yearly",date(2024,2,29)),date(2025,2,28))
        self.assertEqual(care.advance(date(2026,1,31),"monthly",date(2026,1,31)),date(2026,2,28))
        server.post_data("/api/reminders",dict(petId="pip",title="Only once",due=str(date.today())))
        once=server.get_data()["reminders"][0]
        server.post_data("/api/care",dict(action="complete",id=once["id"],due=once["due"]))
        self.assertEqual(len(server.get_data()["reminders"]),1)

    def test_meds(self):
        m=self.demo()["meds"]["pip"][0]
        for action in ["dose","refill","retire"]:
            server.post_data("/api/care",dict(action=action,id=m["id"],cost="10",following=str(date.today()+timedelta(days=5))))
        d=server.get_data()
        self.assertFalse(d["meds"]["pip"])
        self.assertEqual(len(d["log"]),2)
        self.assertEqual(len(d["retired"]["pip"]),1)
        server.post_data("/api/care",dict(action="resume",id=m["id"]))
        self.assertEqual(len(server.get_data()["meds"]["pip"]),1)

    def test_history(self):
        self.demo()
        server.post_data("/api/vaccines",dict(petId="miso",name="Sample vaccine",given="2000-01-01",due="2001-01-01"))
        data=server.get_data()
        self.assertEqual(data["vaccines"]["miso"][1]["status"],"history")
        self.assertEqual(len([c for c in data["care"] if c["key"].startswith("v-")]),1)

    def test_integrations(self):
        d=self.demo()
        names={p["id"]:p["name"] for p in d["pets"]}
        state={}
        with patch.dict(os.environ,{},clear=True), patch.object(sync,"send",return_value={"access_token":"test"}) as http:
            def run():
                for fn in [sync.calendar,sync.home]:
                    fn(d["care"],names,state,lambda:None)
            run()
            http.assert_not_called()
            os.environ.update(GOOGLE_CLIENT_ID="test",GOOGLE_CLIENT_SECRET="test",
                GOOGLE_REFRESH_TOKEN="test",GOOGLE_CALENDAR_ID="demo",HA_URL="https://home.invalid",
                HA_TOKEN="test",HA_NOTIFY="phone")
            run()
            http.assert_not_called()
            os.environ.update(GOOGLE_CALENDAR_MODE="sync",HA_MODE="sync")
            run()
            self.assertEqual(sum("/notify/" in c.args[0] for c in http.call_args_list),3)
            http.reset_mock()
            run()
            self.assertEqual(http.call_count,2)
            d["care"].pop()
            run()
            self.assertEqual(http.call_args_list[-2].args[-1],"DELETE")

    def test_reminder_status_across_midnight(self):
        d=self.demo()
        old=d["reminders"][0]
        today=date.today()
        for offset, status in [(-1,"overdue"),(0,"due"),(30,"soon"),(31,"upcoming")]:
            server.put_data("/api/reminders/"+old["id"],dict(old,due=str(today+timedelta(days=offset))))
            item=server.get_data()["reminders"][0]
            self.assertEqual((item["days"],item["status"]),(offset,status))
        server.post_data("/api/care",dict(id=item["id"],due=item["due"],action="snooze"))
        server.put_data("/api/reminders/"+item["id"],dict(item,title="Updated"))
        self.assertEqual(server.get_data()["reminders"][0]["status"],"snoozed")

    def test_month_end_does_not_drift(self):
        self.demo()
        with server.connect() as db:
            db.execute("UPDATE reminders SET due='2027-01-31',repeat='monthly'")
        for stamp,expected in [("2027-01-31","2027-02-28"),("2027-02-28","2027-03-31")]:
            with server.connect() as db:
                care.action(db,dict(action="complete",id="demo",due=stamp),date.fromisoformat(stamp))
            self.assertEqual(server.get_data()["reminders"][0]["due"],expected)

    def test_same_day_recovery(self):
        archive=backup.snapshot(self.path)
        server.post_data("/api/pets",{"name":"Scout"})
        os.utime(archive,(1,1))
        backup.snapshot(self.path)
        target=self.path/"check"
        backup.restore(archive,target)
        with patch.object(server,"DB_PATH",target/backup.DB):
            self.assertEqual(server.get_data()["pets"][0]["name"],"Scout")

    def test_status_disregards_stale_flags(self):
        self.demo()
        with server.connect() as db:
            db.execute("UPDATE vaccines SET due=?, status='current'",(str(date.today()),))
            db.execute("UPDATE visits SET date=?, upcoming=1",(str(date.today()-timedelta(days=1)),))
        data=server.get_data()
        self.assertEqual(data["vaccines"]["miso"][0]["status"],"due")
        self.assertFalse(data["visits"][0]["upcoming"])

    def test_access(self):
        handler=server.Handler.__new__(server.Handler)
        handler.headers={}
        self.assertFalse(handler.authorized())
        server.AUTH_USER="tester"
        server.AUTH_PASSWORD=os.urandom(18).hex()
        self.assertFalse(handler.authorized())
        handler.headers["Authorization"]="Basic "+base64.b64encode(("tester:"+server.AUTH_PASSWORD).encode()).decode()
        self.assertTrue(handler.authorized())
        for path in ["/private.env","/server.py","/data/login-password","/data/pet_tracker.sqlite3","/.git/config"]:
            self.assertFalse(Path(handler.translate_path(path)).exists())


if __name__=="__main__":
    unittest.main()

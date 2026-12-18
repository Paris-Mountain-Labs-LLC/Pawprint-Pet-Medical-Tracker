"""Integration checks against a disposable household, never an existing volume."""
import base64
import json
from contextlib import contextmanager
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib import request, error

import server
import backup
import sqlite3
from contextlib import closing


@contextmanager
def demo():
    with tempfile.TemporaryDirectory() as root, patch.multiple(
        server, DATA_DIR=Path(root), DB_PATH=Path(root)/"pet_tracker.sqlite3",
        UPLOAD_DIR=Path(root)/"uploads", AUTH_USER="sample", AUTH_PASSWORD="fixture", DEMO=True
    ):
        server.init_db()
        with server.ThreadingHTTPServer(("127.0.0.1",0),server.Handler) as http:
            threading.Thread(target=http.serve_forever,daemon=True).start()
            try:
                yield "http://127.0.0.1:"+str(http.server_port)
            finally:
                http.shutdown()


def api(url, body=None, token=None, path=None, expect=200, origin=None):
    auth = ("Bearer "+token if token is not None else
            "Basic "+base64.b64encode(b"sample:fixture").decode())
    headers = {"Authorization":auth,"Content-Type":"application/json"}
    if origin:
        headers["Origin"]=origin
    endpoint = path or ("/api/ai/tool" if token is not None else "/api/ai")
    req = request.Request(url+endpoint, data=None if body is None else json.dumps(body).encode(),headers=headers)
    try:
        with request.urlopen(req,timeout=5) as response:
            assert response.status==expect
            return json.load(response)
    except error.HTTPError as e:
        with e:
            if e.code!=expect:
                raise AssertionError((e.code,e.read()[:250])) from None
            return e.code


class AssistantTests(unittest.TestCase):
    def setUp(self):
        household=demo()
        self.url=household.__enter__()
        self.addCleanup(household.__exit__,None,None,None)
        self.assertEqual(api(self.url),{"clients":[],"changes":[]})
        self.key=api(self.url,{"action":"create","name":"Test assistant"})["token"]
        self.today=str(date.today())
        self.next=str(date.today()+timedelta(days=5))
        self.weight=dict(pet_id="pip",day=self.today,weight=22,unit="lb")

    def mode(self,mode):
        return api(self.url,dict(action="update",id=1,mode=mode,chip=False))

    def call(self,tool,args,expect=200):
        return api(self.url,dict(tool=tool,args=args),self.key,expect=expect)

    def test_permissions(self):
        self.assertNotIn(self.key,json.dumps(api(self.url)))
        api(self.url,{"action":"create","name":"Bad"},self.key,"/api/ai",401)
        api(self.url,{"action":"create","name":"Bad"},origin="https://untrusted.invalid",expect=403)
        api(self.url,{},None,"/api/ai/tool",403)
        self.call("log_weight",self.weight,403)
        self.call("microchip",{"pet_id":"pip"},403)
        self.call("delete_pet",{},400)
        self.mode("off")
        self.call("list_pets",{},403)
        self.mode("review")
        change=self.call("log_weight",self.weight)
        self.assertFalse(change["saved"])
        self.call("log_weight",self.weight,400)
        api(self.url,dict(action="revoke",id=1))
        self.call("list_pets",{},403)
        api(self.url,dict(action="approve",id=change["id"]),expect=400)
        self.assertEqual(api(self.url)["changes"][0]["state"],"cancelled")

    def test_queue(self):
        self.mode("review")
        before=self.call("weight_history",dict(pet_id="pip"))
        key=self.call("log_weight",self.weight)["id"]
        self.assertEqual(before,self.call("weight_history",dict(pet_id="pip")))
        api(self.url,dict(action="approve",id=key))
        api(self.url,dict(action="approve",id=key),expect=400)
        self.assertEqual(9.98,self.call("weight_history",dict(pet_id="pip"))["readings"][0]["value"])
        api(self.url,dict(action="undo",id=key))
        self.assertEqual(before,self.call("weight_history",dict(pet_id="pip")))
        key=self.call("log_weight",self.weight)["id"]
        api(self.url,dict(action="reject",id=key))
        self.assertEqual(before,self.call("weight_history",dict(pet_id="pip")))

    def test_dose(self):
        self.mode("review")
        med=self.call("medications",dict(pet_id="pip"))["active"][0]
        args=dict(pet_id="pip",day=self.today,medication_id=med["id"],next_due=self.next)
        self.call("log_dose",dict(args,pet_id="miso"),400)
        self.call("log_dose",dict(args,next_due=None),400)
        key=self.call("log_dose",args)["id"]
        with server.connect() as db:
            db.execute("UPDATE medications SET dose='Changed' WHERE id=?",(med["id"],))
        api(self.url,dict(action="approve",id=key),expect=400)
        self.mode("auto")
        key=self.call("log_dose",args)["id"]
        self.call("log_dose",args,400)
        self.assertEqual(self.call("medications",dict(pet_id="pip"))["active"][0]["next"],self.next)
        api(self.url,dict(action="undo",id=key))
        self.assertEqual(self.call("medications",dict(pet_id="pip"))["active"][0]["next"],med["next"])

    def test_concurrent_duplicate(self):
        self.mode("auto")
        def send(_):
            try:
                return self.call("log_weight",self.weight)["saved"]
            except AssertionError as e:
                if 'duplicate' not in str(e):
                    raise
                return False
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(sum(pool.map(send,range(4))),1)
        self.assertEqual(len(api(self.url)["changes"]),1)

    def test_guard_undo(self):
        self.mode("auto")
        self.call("log_weight",dict(self.weight,unit="oz"),400)
        self.call("log_weight",dict(self.weight,weight=-5),400)
        self.call("log_weight",dict(self.weight,day=self.next),400)
        self.call("log_weight",dict(self.weight,extra=1),400)
        for tool,args in [("add_appointment",dict(day=self.next,time="15:30")),
                          ("add_vet_visit",dict(day=self.today))]:
            args.update(pet_id="pip",title="Check")
            key=self.call(tool,args)["id"]
            self.call(tool,args,400)
            api(self.url,dict(action="undo",id=key))
            key=self.call(tool,args)["id"]
            with server.connect() as db:
                table=server.ai.TABLES[tool]
                db.execute(f"UPDATE {table} SET title='Edited' WHERE title='Check'")
            api(self.url,dict(action="undo",id=key),expect=400)

    def test_restore_does_not_reactivate_access(self):
        self.mode("review")
        self.call("log_weight",self.weight)
        dest=server.DATA_DIR/"restored"
        backup.restore(backup.snapshot(server.DATA_DIR),dest)
        with closing(sqlite3.connect(dest/backup.DB)) as db:
            self.assertEqual(db.execute("SELECT digest,mode FROM ai_clients").fetchone(),(None,"off"))
            self.assertEqual(db.execute("SELECT state,request FROM ai_changes").fetchone(),("cancelled",None))

    def test_client_isolation_and_upgrade(self):
        with server.connect() as db:
            db.execute("DROP TRIGGER ai_deleted_log")
            db.execute("DROP TABLE ai_changes")
            db.execute("DROP TABLE ai_clients")
        before=server.get_data()["pets"]
        server.init_db()
        server.init_db()
        self.assertEqual(before,server.get_data()["pets"])
        self.call("list_pets",{},403)
        self.key=api(self.url,dict(action="create",name="Writer"))["token"]
        reader=api(self.url,dict(action="create",name="Reader"))["token"]
        self.mode("auto")
        self.assertTrue(self.call("log_weight",self.weight)["saved"])
        api(self.url,dict(tool="log_weight",args=self.weight),reader,expect=403)
        self.assertEqual(api(self.url)["changes"][0]["name"],"Writer")
        api(self.url,dict(action="revoke",id=1))
        self.assertEqual(len(api(self.url,dict(tool="list_pets",args={}),reader)),2)

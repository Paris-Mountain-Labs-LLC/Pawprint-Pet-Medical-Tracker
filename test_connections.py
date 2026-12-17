import io
import json
import os
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
import server
import sync


class Connections(unittest.TestCase):
    def setUp(self):
        config = dict(GOOGLE_CLIENT_ID="sample", GOOGLE_CLIENT_SECRET="private-value",
                      GOOGLE_REFRESH_TOKEN="private-value", GOOGLE_CALENDAR_ID="calendar",
                      HA_URL="https://ha.invalid", HA_TOKEN="private-value", HA_NOTIFY="phone")
        for ctx in (patch.dict(os.environ, config, clear=True),
                    patch.multiple(server, AUTH_USER="user", AUTH_PASSWORD="pass", DEMO=False)):
            ctx.start()
            self.addCleanup(ctx.stop)
        self.records = {}
        ctx = patch.object(sync, "send", side_effect=self.provider)
        self.http = ctx.start()
        self.addCleanup(ctx.stop)

    def provider(self, url, data, token=None, method="POST"):
        if url.endswith("/token"):
            return {"access_token":"private-value"}
        if method == "GET":
            if url not in self.records:
                raise HTTPError(url,404,"missing",{},io.BytesIO())
            return self.records[url]
        if method == "DELETE":
            del self.records[url]
        elif method == "PATCH":
            self.records[url].update(data)
        else:
            target = url+"/"+data["id"] if "id" in data else url
            self.records[target] = data.copy()
        return {}

    def request(self, payload=None, auth=True, target=None):
        class Client:
            def makefile(self, *args):
                return io.BytesIO(raw)
            def sendall(self, data):
                buf.write(data)
        buf = io.BytesIO()
        path = target or ("GET /api/integrations" if payload is None else "POST /api/integrations/test")
        body = b"" if payload is None else json.dumps(payload).encode()
        headers = [path+" HTTP/1.0","Host: localhost","Content-Type: application/json",
                   "Content-Length: "+str(len(body))]
        if auth:
            headers.append("Authorization: Basic dXNlcjpwYXNz")
        raw = "\r\n".join(headers+["",""]).encode()+body
        server.Handler(Client(),("127.0.0.1",1234),None)
        head,body = buf.getvalue().split(b"\r\n\r\n",1)
        self.assertNotIn(b"private-value",body)
        return int(head.split()[1]), body

    def test_export_files(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            with patch.multiple(server,DATA_DIR=root,DB_PATH=root/"sample.db",UPLOAD_DIR=root/"uploads",DEMO=True):
                server.init_db()
                server.UPLOAD_DIR.mkdir(exist_ok=True)
                (server.UPLOAD_DIR/"sample.pdf").write_bytes(b"fictional proof")
                with server.connect() as db:
                    db.execute("INSERT INTO documents(id,pet_id,name,file_path) VALUES (1,'pip','proof','uploads/sample.pdf')")
                url="/api/documents/1/file?pet="
                for method in ("GET ", "HEAD "):
                    for resource in ("vet-pdf.js","api/documents/1/file?pet=pip"):
                        self.assertEqual(self.request(auth=False,target=method+"/"+resource)[0],401)
                    self.assertEqual(self.request(target=method+url+"miso")[0],404)
                    self.assertEqual(self.request(target=method+url+"pip")[0],200)
                self.assertEqual(self.request(target="GET "+url+"pip")[1],b"fictional proof")
                self.assertEqual(self.request(target="GET /vet-pdf.js")[0],200)
                self.assertEqual(self.request(target="GET /vet-pdf.mjs")[0],404)
                self.http.assert_not_called()

    def test_fresh_install(self):
        with patch.dict(os.environ,{},clear=True):
            self.assertEqual(json.loads(self.request()[1]),{"google":"off","home":"off"})
            for service in sync.SERVICES:
                self.assertEqual(self.request({"service":service})[0],400)
            self.http.assert_not_called()

    def test_off_even_with_credentials(self):
        for flag in ("off","true","invalid","test","sync"):
            os.environ.update(GOOGLE_CALENDAR_MODE=flag,HA_MODE=flag,DEMO="1")
            self.assertEqual(json.loads(self.request()[1]),{"google":"off","home":"off"})
        for flag in ("off","true","invalid",""):
            os.environ.update(GOOGLE_CALENDAR_MODE=flag,HA_MODE=flag,DEMO="0")
            self.assertEqual(json.loads(self.request()[1]),{"google":"off","home":"off"})
            for service in sync.SERVICES:
                self.assertEqual(self.request({"service":service})[0],400)
        self.http.assert_not_called()

    def test_manual_isolation_and_cleanup(self):
        for service,(flag,_) in sync.SERVICES.items():
            with patch.dict(os.environ,{flag:"test"}):
                self.http.reset_mock()
                sync.calendar([],{}, {}, lambda:None)
                sync.home([],{}, {}, lambda:None)
                self.assertEqual(self.request({"service":service},False)[0],401)
                self.assertEqual(self.request({"service":service,"url":"ignored"})[0],400)
                self.assertEqual(self.request({"service":"home" if service=="google" else "google"})[0],400)
                self.http.assert_not_called()
                code,body = self.request({"service":service})
                self.assertEqual(code,200)
                self.assertTrue(json.loads(body)["ok"])
                self.assertTrue(self.http.called)
                self.assertFalse(self.records)
                for c in self.http.call_args_list:
                    self.assertEqual("ha.invalid" in c.args[0],service=="home")
                    self.assertNotIn("/notify/",c.args[0])
                    self.assertNotIn("sensor.pawprint_care",c.args[0])

    def test_missing_or_insecure_configuration(self):
        os.environ.update(HA_URL="http://ha.invalid",HA_MODE="test",
                          GOOGLE_CLIENT_SECRET="",GOOGLE_CALENDAR_MODE="sync")
        for service in sync.SERVICES:
            self.assertEqual(sync.mode(service),"incomplete")
            self.assertFalse(sync.connection_test(service)[0])
        self.http.assert_not_called()

    def test_interrupted_write(self):
        os.environ["HA_MODE"]="test"
        def interrupted(*args):
            result = self.provider(*args)
            if len(args)==3:
                raise TimeoutError("private-value")
            return result
        self.http.side_effect=interrupted
        self.assertEqual(self.request({"service":"home"})[0],400)
        self.assertFalse(self.records)

    def test_cleanup_warning(self):
        os.environ["GOOGLE_CALENDAR_MODE"]="test"
        def interrupted(*args):
            if args[-1]=="DELETE":
                raise TimeoutError("private-value")
            return self.provider(*args)
        self.http.side_effect=interrupted
        code,body=self.request({"service":"google"})
        self.assertEqual(code,400)
        self.assertIn(b"Could not confirm cleanup",body)

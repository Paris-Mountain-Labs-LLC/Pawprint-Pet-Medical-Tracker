import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError
import server
import sync


class Usability(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        settings = patch.multiple(server, DATA_DIR=self.root, DB_PATH=self.root/"test.sqlite",
                                  UPLOAD_DIR=self.root/"uploads", DEMO=True)
        settings.start()
        self.addCleanup(settings.stop)
        server.init_db()

    def form(self, **fields):
        form = server.MultipartForm()
        for name, value in fields.items():
            form.add_field(name, value)
        return form

    def test_weight(self):
        payload = dict(petId="pip", weight="22", weightUnit="lb", date="2026-01-01")
        server.post_data("/api/weights",payload)
        item = server.get_data()["weight"]["pip"][0]
        self.assertEqual(item["v"],9.98)
        for note in ("Before", "After"):
            server.put_data("/api/weights/"+str(item["id"]), dict(payload,weightUnit="kg",weight="9.46",note=note))
            self.assertEqual(server.get_data()["weight"]["pip"][0]["v"],9.46)
        pet = server.save_pet_form(self.form(name="Puppy",weightUnit="lb",weight="22"))
        self.assertEqual(server.get_data()["weight"][pet][0]["v"],22)
        server.post_data("/api/weights",dict(payload,petId=pet,weight="10",weightUnit="kg"))
        self.assertIn(22.05,[r["v"] for r in server.get_data()["weight"][pet]])
        for invalid in ("NaN","-1","inf","0"):
            with self.assertRaises(ValueError):
                server.post_data("/api/weights",dict(payload,weight=invalid))

    def test_attachments(self):
        for title in ["A","B"]:
            form=self.form(petId="miso",title=title,type="Lab",date="2026-11-17")
            form.add_file("file",server.UploadedFile(title+".pdf","application/pdf",title.encode()))
            server.save_record_form(form)
        server.init_db()
        data=server.get_data()
        docs={d["name"]:d for d in data["documents"]["miso"]}
        recs={r["title"]:r for r in data["records"]["miso"]}
        for title,r in recs.items():
            self.assertEqual(r["documentIds"],[docs[title]["id"]])
            self.assertEqual((self.root/docs[title]["filePath"]).read_text(),title)
        link=self.form(petId="miso",title="A",documentIds=docs["B"]["id"])
        server.save_record_form(link,recs["A"]["id"])
        self.assertTrue(all(r["documentIds"]==[docs["B"]["id"]] for r in server.get_data()["records"]["miso"]))
        with self.assertRaises(ValueError):
            server.save_record_form(self.form(petId="pip",title="Cross",documentIds=docs["B"]["id"]))
        self.assertFalse(server.get_data()["records"].get("pip"))
        server.delete_data("/api/documents/"+str(docs["B"]["id"]))
        self.assertTrue(all(not r["documentIds"] for r in server.get_data()["records"]["miso"]))

    def test_vets_and_appointments(self):
        server.post_data("/api/vets",dict(name="Oak",assignedPets=["miso"]))
        self.assertEqual({p["id"]:p["vetId"] for p in server.get_data()["pets"]},{"miso":"oak","pip":None})
        server.save_pet_form(self.form(name="Pip",vetId="oak"),"pip")
        self.assertTrue(all(p["vetId"]=="oak" for p in server.get_data()["pets"]))
        server.put_data("/api/vets/oak",dict(name="Oak",assignedPets=["pip"]))
        self.assertEqual({p["id"]:p["vetId"] for p in server.get_data()["pets"]},{"miso":None,"pip":"oak"})
        visit=dict(petId="pip",title="Annual",place="Oak",kind="Wellness",date="2026-12-17",time="13:25",totalCost="29")
        server.post_data("/api/visits",visit)
        record=next(v for v in server.get_data()["visits"] if v["title"]=="Annual")
        self.assertEqual({k:record[k] for k in visit},visit)

    def test_sync_feedback(self):
        data=lambda:dict(demo=False,care=[],pets=[])
        with patch.object(sync,"_status",{}),patch.object(sync,"mode",return_value="sync"),patch.object(sync,"home") as home,patch.object(sync,"calendar") as google:
            for problem, msg in [(HTTPError("x",401,"secret",{},None),"authorization"),(URLError("secret"),"network")]:
                google.side_effect=problem
                self.assertTrue(sync.run_sync(data,self.root,"google"))
                self.assertIn(msg,sync.status()["google"]["error"])
                self.assertNotIn("secret",str(sync.status()))
            google.side_effect=None
            sync.run_sync(data,self.root,"google")
            result=sync.status()["google"]
            self.assertTrue(result["lastSuccess"])
            self.assertEqual(result["count"],0)
            self.assertIsNone(result["error"])
            home.assert_not_called()
            sync.run_sync(lambda:dict(demo=False,care=[dict(days=i,snooze=None) for i in (-1,0,30,31)],pets=[]),self.root,"home")
            self.assertEqual(sync.status()["home"]["count"],3)

    def test_profile_conversion(self):
        with server.connect() as db:
            db.execute("UPDATE pets SET weight_min=10,weight_max=20 WHERE id='pip'")
        for pet in ("pip", "miso"):
            for i, value in enumerate([9.46, 14.01]):
                server.post_data("/api/weights", dict(petId=pet, weight=value, weightUnit="kg",
                                 date=f"2026-01-0{i+1}", note="Original"))
        before = server.get_data()
        def profile(data):
            return next(p for p in data["pets"] if p["id"] == "pip")
        def change(old, new):
            server.save_pet_form(self.form(name="Pip", previousUnit=old, weightUnit=new), "pip")
        change("kg", "lb")
        after = server.get_data()
        preview = profile(before)["weightPreview"]
        self.assertEqual(profile(after)["weight"], preview["latest"])
        self.assertEqual(profile(after)["weightRange"], [22.05,44.09])
        self.assertEqual(profile(after)["weightUnit"], "lb")
        self.assertEqual(after["weight"]["miso"], before["weight"]["miso"])
        self.assertEqual([r["v"] for r in after["weight"]["pip"]], [20.86,30.89])
        for invalid in [("kg","lb"),("lb","oz")]:
            with self.assertRaises(ValueError):
                change(*invalid)
        self.assertEqual(server.get_data()["weight"],after["weight"])
        change("lb", "kg")
        self.assertEqual(server.get_data()["weight"],before["weight"])
        self.assertEqual(profile(server.get_data())["weightRange"],[10,20])

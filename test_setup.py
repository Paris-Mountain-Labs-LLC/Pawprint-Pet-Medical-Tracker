import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import connect
import sync


class Setup(unittest.TestCase):
    def test_private_file(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"private.env"
            path.write_text("TZ=UTC\nHA_MODE=off\n")
            connect.save(path,{"HA_MODE":"test","HA_TOKEN":"synthetic"})
            self.assertEqual(path.stat().st_mode & 0o777,0o600)
            self.assertEqual(connect.read_values(path),dict(TZ="UTC",HA_MODE="test",HA_TOKEN="synthetic"))
            with self.assertRaises(ValueError):
                connect.save(path,{"HA_TOKEN":"invalid\nHA_MODE=sync"})
            self.assertEqual(connect.read_values(path)["HA_MODE"],"test")

    def test_google_desktop(self):
        with tempfile.TemporaryDirectory() as temp,patch.object(connect,'receive',return_value=('http://127.0.0.1/','test')),patch.object(sync,'send') as send:
            path=Path(temp)/"sample.json"
            path.write_text(json.dumps(dict(installed=dict(client_id='test.apps.googleusercontent.com',client_secret='test'))))
            grant=dict(access_token='access',refresh_token='refresh',scope=connect.SCOPE)
            send.side_effect=[grant,{'id':'calendar'},grant]
            result=connect.google(path)
            self.assertEqual(result["GOOGLE_CALENDAR_MODE"],"test")
            self.assertEqual(result["GOOGLE_CALENDAR_ID"],"calendar")
            self.assertIn(b"code_verifier",send.call_args_list[0].args[1])
            self.assertEqual(connect.google(path,"calendar"),result)
            self.assertEqual(send.call_count,3)

    def test_refresh_does_not_duplicate(self):
        with patch.dict(os.environ,dict(GOOGLE_CLIENT_ID="x",GOOGLE_CLIENT_SECRET="x",
             GOOGLE_CALENDAR_ID="cal",GOOGLE_REFRESH_TOKEN="grant1",GOOGLE_CALENDAR_MODE="sync"),clear=True),patch.object(sync,"send",return_value={"access_token":"x"}) as send:
            state={}
            items=[dict(petId="id",key="1",title="Sample",due="2027-01-01")]
            sync.calendar(items,{},state,lambda:None)
            os.environ['GOOGLE_REFRESH_TOKEN']='grant2'
            sync.calendar(items,{},state,lambda:None)
            self.assertEqual(send.call_count,3)

    def test_home_setup(self):
        with patch.object(connect.sys.stdin,"isatty",return_value=True),patch.object(connect.getpass,"getpass",return_value='sample'):
            self.assertEqual(connect.home('https://example.invalid/')["HA_MODE"],'test')
            with self.assertRaises(ValueError):
                connect.home('http://example.invalid')

import unittest
from server import update_status, VERSION


class Updates(unittest.TestCase):
    def test_beta(self):
        data = [{"tag_name": version} for version in ("v0.1.0-beta.10","v0.1.0-beta.2", "malformed")]
        data.append({"tag_name":"v9.0.0","draft":True})
        self.assertEqual(update_status(data,"v0.1.0-beta.1"), {"latest":"v0.1.0-beta.10","available":True})
        self.assertEqual(update_status(data,"v0.1.0"), {"latest":None,"available":False})
        data.append({"tag_name":"v0.1.0"})
        self.assertTrue(update_status(data,"v0.1.0-beta.10")["available"])
        self.assertFalse(update_status(data,"v0.1.0")["available"])

    def test_no_downgrade(self):
        self.assertFalse(update_status([{"tag_name":VERSION}])["available"])
        self.assertFalse(update_status([{"tag_name":"v0.0.1"}])["available"])
        self.assertIsNone(update_status([])["latest"])

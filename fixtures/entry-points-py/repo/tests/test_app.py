import unittest

from server import index


def test_index():
    assert index() == "ok"


class AppTest(unittest.TestCase):
    def test_items(self):
        self.assertEqual(1, 1)

    def helper(self):
        return None


class TestPlain:
    def test_ok(self):
        assert True

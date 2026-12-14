"""Standalone tests. All file operations use a private temporary directory."""
import importlib.util
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

from aiohttp import web
from PIL import Image


def load(base):
    spec = importlib.util.spec_from_file_location("gallery_test", Path(__file__).resolve().parents[1]/"__init__.py")
    module = importlib.util.module_from_spec(spec)
    modules = {"folder_paths": types.SimpleNamespace(get_input_directory=lambda: str(base)),
               "server": types.SimpleNamespace(PromptServer=types.SimpleNamespace(
                   instance=types.SimpleNamespace(routes=web.RouteTableDef())))}
    with patch.dict(sys.modules, modules):
        spec.loader.exec_module(module)
    return module


class TestGallery(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.g = load(self.base)
        for name, color in [("a","red"),("b","red"),("c","blue")]:
            Image.new("RGB",(12,12),color).save(self.base/(name+".png"))

    def test_duplicates(self):
        groups = self.g.duplicate_groups()["groups"]
        self.assertEqual(len(groups),1)
        self.assertEqual({p for p,_ in groups[0]}, {"a.png","b.png"})

    def test_restore_and_collision(self):
        item = self.g.scan()[0]
        self.g.move_files([item],False)
        dest = self.base/item[0]
        dest.write_bytes(b"replacement")
        self.assertTrue(self.g.move_files([item],True)["failed"])
        self.assertEqual(dest.read_bytes(),b"replacement")
        dest.unlink()
        self.assertTrue(self.g.move_files([item],True)["moved"])

    def test_purge(self):
        items = self.g.scan()
        self.g.move_files(items[:1], False)
        first = self.g.scan(True,True)["snapshot"]
        self.assertRaises(ValueError,self.g.empty_trash,first,"EMPTY 2")
        self.g.move_files(items[1:2],False)
        self.assertRaises(ValueError,self.g.empty_trash,first,"EMPTY 2")
        token = self.g.scan(True,True)["snapshot"]
        self.assertEqual(self.g.empty_trash(token,"EMPTY 2")["removed"],2)
        self.assertEqual(len(self.g.scan()),1)

    def test_paths(self):
        for path in ["../x.png",".ng8-trash/a.png","/abs.png","bad.exe","x:y.png"]:
            self.assertRaises(ValueError,self.g.checked,self.base,path)

    def test_organize(self):
        self.g.organize({"action":"mkdir","name":"refs"})
        raw = (self.base/"a.png").read_bytes()
        self.g.accept_upload("refs","another.png",raw)
        self.assertRaises(FileExistsError,self.g.accept_upload,"refs","another.png",raw)
        self.g.organize({"action":"folderRename","folder":"refs","name":"new"})
        self.assertEqual((self.base/"new/another.png").read_bytes(),raw)


if __name__ == "__main__":
    unittest.main()

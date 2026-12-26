import io
import zipfile
import unittest
from pathlib import Path
from tests.fixture import make
from editor import parse_pptx

class PptxTest(unittest.TestCase):
    def test_order_and_editable_text(self):
        layout, warnings = parse_pptx(make())
        self.assertEqual((1056,594), (layout["width"],layout["height"]))
        self.assertEqual(2, len(layout["pages"]))
        first=layout["pages"][0]["blocks"][0]
        self.assertEqual("Editable slide 2\nNext line",first["text"])
        self.assertEqual("text",first["type"])
        self.assertEqual(79,first["x"])
        self.assertTrue(first["bold"])
        self.assertTrue(warnings)
    def test_real_deck_contains_editable_shapes_images_and_text(self):
        sample=Path(__file__).resolve().parents[1]/"examples"/"editable-deck.pptx"
        layout,_=parse_pptx(sample.read_bytes())
        self.assertEqual(2,len(layout["pages"]))
        for page in layout["pages"]:
            self.assertEqual({"image","shape","text"},{b["type"] for b in page["blocks"]})
        self.assertEqual("01  PDFの構成を確認する",layout["pages"][0]["blocks"][1]["text"])
    def test_reject_garbage(self):
        with self.assertRaises(zipfile.BadZipFile):parse_pptx(b"bad")
    def test_reject_dtd(self):
        s=io.BytesIO()
        with zipfile.ZipFile(s,'w') as z:
            z.writestr("ppt/presentation.xml",b"<!DOCTYPE unsafe><a/>")
        with self.assertRaises(ValueError):parse_pptx(s.getvalue())
if __name__=="__main__":unittest.main()

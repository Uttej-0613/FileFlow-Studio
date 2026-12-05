import tempfile
import unittest
from pathlib import Path
from pypdf import PdfReader, PdfWriter
from companion.fileflow import pdf_operation, page_indices, ocr

class CompanionTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.root=Path(self.tmp.name)
        self.source=self.root/'input.pdf'; w=PdfWriter(); w.add_blank_page(100,200);w.add_blank_page(200,300);w.write(self.source)
    def tearDown(self): self.tmp.cleanup()
    def test_merge(self):
        out=self.root/'merged.pdf'; self.assertEqual(pdf_operation('merge',[self.source,self.source],out),4);self.assertEqual(len(PdfReader(out).pages),4)
    def test_select_reorder(self):
        out=self.root/'selected.pdf';pdf_operation('select',[self.source],out,'2,1,2');self.assertEqual([int(p.mediabox.width) for p in PdfReader(out).pages],[200,100,200])
    def test_rotate(self):
        out=self.root/'rotated.pdf';pdf_operation('rotate',[self.source],out,degrees=270);self.assertEqual([p.rotation for p in PdfReader(out).pages],[270,270])
    def test_compress(self):
        out=self.root/'compressed.pdf';pdf_operation('compress',[self.source],out);self.assertEqual(len(PdfReader(out).pages),2)
    def test_invalid_ranges(self):
        for s in ('0','3','2-1','1,,2','-1','x','1-2-3'):
            with self.subTest(s=s),self.assertRaises(ValueError):page_indices(s,2)
    def test_no_overwrite(self):
        before=self.source.read_bytes()
        with self.assertRaises(FileExistsError):pdf_operation('merge',[self.source],self.source)
        self.assertEqual(self.source.read_bytes(),before)
    def test_encrypted(self):
        w=PdfWriter();w.add_blank_page(100,100);w.encrypt('secret');f=self.root/'encrypted.pdf';w.write(f)
        with self.assertRaises(ValueError):pdf_operation('merge',[f],self.root/'out.pdf')
    def test_bad_ocr_type(self):
        with self.assertRaises(ValueError):ocr(self.source,self.root/'out.txt')
if __name__=='__main__':unittest.main()

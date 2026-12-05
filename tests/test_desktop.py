import io, os, shutil, tempfile, time, unittest, zipfile
from pathlib import Path
from unittest.mock import patch
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject
from companion.fileflow import split_pdf, extract_text, ocr, pdf_operation
from companion.studio import execute, create_app

class ExtendedTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);self.source=self.root/'input.pdf'
        w=PdfWriter();w.add_blank_page(100,200);w.add_blank_page(200,300);w.write(self.source)
    def tearDown(self):self.temp.cleanup()
    def test_split(self):
        out=self.root/'pages.zip';self.assertEqual(split_pdf(self.source,out),2)
        with zipfile.ZipFile(out) as z:
            self.assertEqual(z.namelist(),['page-0001.pdf','page-0002.pdf']);self.assertEqual(z.testzip(),None)
            self.assertEqual([int(PdfReader(io.BytesIO(z.read(n))).pages[0].mediabox.width) for n in z.namelist()],[100,200])
    def test_extract_text(self):
        source=self.root/'with-text.pdf';w=PdfWriter();page=w.add_blank_page(300,200)
        font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')})
        page[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):w._add_object(font)})})
        stream=DecodedStreamObject();stream.set_data(b'BT /F1 18 Tf 20 100 Td (FileFlow sample text) Tj ET');page[NameObject('/Contents')]=w._add_object(stream);w.write(source)
        out=self.root/'text.txt';self.assertEqual(extract_text(source,out),1);self.assertIn('FileFlow sample text',out.read_text())
    def test_invalid_command(self):
        with self.assertRaises(ValueError):pdf_operation('unknown',[self.source],self.root/'out.pdf')
    def test_dispatch(self):
        out=self.root/'out.pdf';execute('select',[self.source],out,'2,1');self.assertEqual(int(PdfReader(out).pages[0].mediabox.width),200)
        with self.assertRaises(ValueError):execute('split',[],self.root/'out.zip')
    @unittest.skipUnless(shutil.which('tesseract'),'Tesseract not installed')
    def test_ocr_real(self):
        im=Image.new('RGB',(1000,180),'white');draw=ImageDraw.Draw(im)
        try:font=ImageFont.truetype('DejaVuSans.ttf',64)
        except OSError:self.skipTest('Test font unavailable')
        draw.text((25,35),'FILEFLOW TEST 123',font=font,fill='black');src=self.root/'scan.png';im.save(src);out=self.root/'ocr.txt';ocr(src,out);self.assertIn('FILEFLOW TEST 123',out.read_text().upper())
    @unittest.skipUnless(os.environ.get('DISPLAY') or os.name=='nt','Desktop display unavailable')
    def test_desktop_tabs_and_merge(self):
        root,pages=create_app()
        try:
            self.assertEqual(len(pages),7);page=pages['merge'];page.paths=[self.source,self.source];page.refresh();out=self.root/'merged.pdf'
            with patch('companion.studio.filedialog.asksaveasfilename',return_value=str(out)):page.run()
            deadline=time.monotonic()+10
            while page.busy and time.monotonic()<deadline:root.update();time.sleep(.02)
            self.assertFalse(page.busy);self.assertTrue(page.status.get().startswith('Saved:'));self.assertEqual(len(PdfReader(out).pages),4)
        finally:root.destroy()
if __name__=='__main__':unittest.main()

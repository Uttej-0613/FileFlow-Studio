import subprocess, sys, tempfile, unittest
from pathlib import Path
import fitz
from docx import Document
from pptx import Presentation
from openpyxl import Workbook, load_workbook
from odf.opendocument import OpenDocumentText
from odf.text import P

ROOT = Path(__file__).resolve().parents[1]
CONVERTER = ROOT / "companion" / "office_convert.py"

class OfficeConversionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="fileflow-office-test-")
        self.root = Path(self.tmp.name)
        self.pdf = self.root / "source.pdf"
        doc = fitz.open()
        page = doc.new_page()
        page.insert_text((72, 72), "FileFlow real conversion fixture")
        page.insert_text((72, 110), "Second line with numeric value 123")
        doc.save(self.pdf)
        doc.close()

    def tearDown(self):
        self.tmp.cleanup()

    def run_conversion(self, op, source, suffix):
        output = self.root / ("output" + suffix)
        result = subprocess.run([sys.executable, str(CONVERTER), op, str(source), str(output)],
                                cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stderr or result.stdout)
        self.assertTrue(output.is_file())
        self.assertGreater(output.stat().st_size, 0)
        return output

    def make_docx(self):
        path = self.root / "source.docx"
        doc = Document(); doc.add_heading("FileFlow fixture", 1); doc.add_paragraph("Real DOCX paragraph.")
        doc.save(path); return path

    def make_pptx(self):
        path = self.root / "source.pptx"
        prs = Presentation(); slide = prs.slides.add_slide(prs.slide_layouts[5])
        box = slide.shapes.add_textbox(500000, 500000, 8000000, 1500000); box.text = "FileFlow presentation fixture"
        prs.save(path); return path

    def make_xlsx(self):
        path = self.root / "source.xlsx"
        wb = Workbook(); ws = wb.active; ws.append(["Name", "Value"]); ws.append(["FileFlow", 123]); wb.save(path)
        return path

    def make_odt(self):
        path = self.root / "source.odt"
        doc = OpenDocumentText(); doc.text.addElement(P(text="FileFlow ODT fixture")); doc.save(str(path))
        return path

    def test_docx_to_pdf(self):
        out = self.run_conversion("docx-to-pdf", self.make_docx(), ".pdf")
        with fitz.open(out) as pdf: self.assertIn("Real DOCX paragraph", pdf[0].get_text())

    def test_pptx_to_pdf(self):
        out = self.run_conversion("pptx-to-pdf", self.make_pptx(), ".pdf")
        with fitz.open(out) as pdf: self.assertGreaterEqual(len(pdf), 1)

    def test_xlsx_to_pdf(self):
        out = self.run_conversion("xlsx-to-pdf", self.make_xlsx(), ".pdf")
        with fitz.open(out) as pdf: self.assertGreaterEqual(len(pdf), 1)

    def test_odt_to_pdf(self):
        out = self.run_conversion("odt-to-pdf", self.make_odt(), ".pdf")
        with fitz.open(out) as pdf: self.assertIn("FileFlow ODT fixture", pdf[0].get_text())

    def test_pdf_to_docx(self):
        out = self.run_conversion("pdf-to-docx", self.pdf, ".docx")
        self.assertIn("FileFlow real conversion fixture", "\n".join(p.text for p in Document(out).paragraphs))

    def test_pdf_to_xlsx(self):
        out = self.run_conversion("pdf-to-xlsx", self.pdf, ".xlsx")
        wb = load_workbook(out, read_only=True)
        self.assertIn("FileFlow real conversion fixture", str(wb.active["A1"].value))
        wb.close()

    def test_pdf_to_pptx(self):
        out = self.run_conversion("pdf-to-pptx", self.pdf, ".pptx")
        prs = Presentation(out); self.assertEqual(len(prs.slides), 1)
        self.assertIn("FileFlow real conversion fixture", "\n".join(s.text for s in prs.slides[0].shapes if s.has_text_frame))

if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""Isolated FileFlow Office/PDF conversion worker. Files are job-scoped and never persisted."""
import os, sys, subprocess, tempfile, shutil
from pathlib import Path

OP, SOURCE, DEST = sys.argv[1:4]
src, dst = Path(SOURCE), Path(DEST)
MAX_PAGES = 100

def office_to_pdf():
    if shutil.which("libreoffice") is None:
        raise RuntimeError("LibreOffice is required for Office to PDF conversions.")
    profile = Path(tempfile.mkdtemp(prefix="fileflow-lo-profile-"))
    outdir = dst.parent
    try:
        cmd = ["libreoffice", "--headless", "--nologo", "--nodefault", "--nolockcheck",
               "--nofirststartwizard", f"-env:UserInstallation={profile.as_uri()}",
               "--convert-to", "pdf", "--outdir", str(outdir), str(src)]
        run = subprocess.run(cmd, capture_output=True, text=True, timeout=110,
                             env={**os.environ, "HOME": str(profile), "SAL_USE_VCLPLUGIN": "svp"})
        produced = outdir / (src.stem + ".pdf")
        if run.returncode or not produced.exists():
            raise RuntimeError((run.stderr or run.stdout or "LibreOffice conversion failed.")[-1200:])
        if produced != dst:
            produced.replace(dst)
    finally:
        shutil.rmtree(profile, ignore_errors=True)

def pdf_to_office():
    import fitz
    doc = fitz.open(src)
    if doc.is_encrypted or not 1 <= len(doc) <= MAX_PAGES:
        raise ValueError("PDF must be unencrypted and contain 1–100 pages.")
    if OP == "pdf-to-docx":
        from docx import Document
        out = Document()
        for page_no, page in enumerate(doc):
            if page_no: out.add_page_break()
            blocks = page.get_text("blocks", sort=True)
            for block in blocks:
                text = str(block[4]).strip()
                if text:
                    for paragraph in text.splitlines():
                        if paragraph.strip(): out.add_paragraph(paragraph.strip())
        out.save(dst)
    elif OP == "pdf-to-xlsx":
        from openpyxl import Workbook
        wb = Workbook()
        for page_no, page in enumerate(doc, 1):
            ws = wb.active if page_no == 1 else wb.create_sheet()
            ws.title = f"Page {page_no}"
            lines = [line.strip() for line in page.get_text("text").splitlines() if line.strip()]
            for line in lines: ws.append([line])
            ws.column_dimensions["A"].width = 100
        wb.save(dst)
    elif OP == "pdf-to-pptx":
        from pptx import Presentation
        from pptx.util import Inches, Pt
        prs = Presentation()
        prs.slide_width, prs.slide_height = Inches(10), Inches(7.5)
        for page in doc:
            slide = prs.slides.add_slide(prs.slide_layouts[6])
            text = page.get_text("text").strip()
            box = slide.shapes.add_textbox(Inches(.55), Inches(.4), Inches(8.9), Inches(6.7))
            tf = box.text_frame
            tf.word_wrap = True
            lines = text.splitlines() or ["(No selectable text on this page)"]
            tf.text = lines[0][:3000]
            tf.paragraphs[0].font.size = Pt(16)
            for line in lines[1:]:
                p = tf.add_paragraph(); p.text = line[:3000]; p.font.size = Pt(12)
        prs.save(dst)
    else:
        raise ValueError("Unsupported conversion operation.")
    doc.close()

try:
    if OP in {"docx-to-pdf", "pptx-to-pdf", "xlsx-to-pdf", "odt-to-pdf"}:
        office_to_pdf()
    elif OP in {"pdf-to-docx", "pdf-to-xlsx", "pdf-to-pptx"}:
        pdf_to_office()
    else:
        raise ValueError("Unsupported conversion operation.")
    if not dst.exists() or dst.stat().st_size == 0:
        raise RuntimeError("The conversion engine produced no output.")
    print(f"Converted {src.name} to {dst.name} ({dst.stat().st_size} bytes).")
except Exception as exc:
    print(str(exc), file=sys.stderr)
    sys.exit(1)

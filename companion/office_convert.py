#!/usr/bin/env python3
"""Isolated FileFlow Office/PDF conversion worker. Files are job-scoped and never persisted."""
import os, sys, subprocess, tempfile, shutil, zipfile
from pathlib import Path

OP, SOURCE, DEST = sys.argv[1:4]
src, dst = Path(SOURCE), Path(DEST)
MAX_PAGES = 100

def validate_office_package():
    required = {
        "docx-to-pdf": "[Content_Types].xml",
        "pptx-to-pdf": "[Content_Types].xml",
        "xlsx-to-pdf": "[Content_Types].xml",
        "odt-to-pdf": "content.xml",
    }[OP]
    with zipfile.ZipFile(src) as archive:
        infos = archive.infolist()
        if len(infos) > 5000 or sum(x.file_size for x in infos) > 256 * 1024 * 1024:
            raise ValueError("Office package expands beyond the safe processing limit.")
        if any(x.file_size > 0 and x.file_size / max(1, x.compress_size) > 100 for x in infos):
            raise ValueError("Office package compression ratio exceeds the safety limit.")
        names = {x.filename for x in infos}
        if required not in names:
            raise ValueError("The uploaded file is not a valid supported Office document.")
        if any(name.lower().endswith("vbaproject.bin") for name in names):
            raise ValueError("Macro-enabled Office files are not supported.")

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
        import fitz
        with fitz.open(produced) as pdf:
            if pdf.is_encrypted or not 1 <= len(pdf) <= MAX_PAGES:
                raise ValueError("Converted PDF must contain 1–100 pages.")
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
            tables = page.find_tables().tables
            if tables:
                for table in tables:
                    for row in table.extract(): ws.append([str(cell or "") for cell in row])
                    ws.append([])
            else:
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
        validate_office_package()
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

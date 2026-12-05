"""Optional local-only PDF and OCR commands. No network calls or upload server."""
import argparse
import io
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

MAX_BYTES = 100 * 1024 * 1024
MAX_PAGES = 500


def checked_file(path):
    p = Path(path)
    if not p.is_file() or p.stat().st_size > MAX_BYTES:
        raise ValueError(f"Missing file or file exceeds 100 MB: {p}")
    return p


def read_pdf(path):
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(checked_file(path).read_bytes()), strict=False)
    if reader.is_encrypted:
        raise ValueError("Encrypted PDFs are not supported.")
    if not 0 < len(reader.pages) <= MAX_PAGES:
        raise ValueError("PDF must contain 1–500 pages.")
    return reader


def page_indices(spec, total):
    """One-based comma-separated pages/ranges; preserves order and duplicates."""
    if not spec or len(spec) > 4000:
        raise ValueError("Provide page numbers, e.g. 3,1-2.")
    result = []
    for token in spec.split(','):
        bits = token.strip().split('-')
        if len(bits) not in (1, 2) or any(not b.isascii() or not b.isdigit() for b in bits):
            raise ValueError("Invalid page selection.")
        start, end = int(bits[0]), int(bits[-1])
        if not 1 <= start <= end <= total:
            raise ValueError(f"Page selection must be within 1–{total}.")
        result.extend(range(start - 1, end))
        if len(result) > MAX_PAGES:
            raise ValueError("Output exceeds 500 pages.")
    return result


def write_new(path, data):
    # Exclusive creation prevents accidental overwrite of source or existing output.
    if len(data) > MAX_BYTES:
        raise ValueError("Output exceeds 100 MB.")
    with Path(path).open('xb') as f:
        f.write(data)


def pdf_operation(command, inputs, output, pages=None, degrees=90):
    from pypdf import PdfWriter
    if command not in {"merge", "select", "rotate", "compress"}:
        raise ValueError("Unknown PDF operation.")
    if not inputs or len(inputs) > 50 or sum(checked_file(p).stat().st_size for p in inputs) > MAX_BYTES:
        raise ValueError("Choose 1–50 PDFs, 100 MB combined maximum.")
    if command != 'merge' and len(inputs) != 1:
        raise ValueError("Choose exactly one PDF.")
    writer = PdfWriter()
    for source in inputs:
        reader = read_pdf(source)
        indices = page_indices(pages, len(reader.pages)) if command == 'select' else range(len(reader.pages))
        if len(writer.pages) + len(indices) > MAX_PAGES:
            raise ValueError("Output exceeds 500 pages.")
        for index in indices:
            page = writer.add_page(reader.pages[index])
            if command == 'rotate':
                if degrees not in (90, 180, 270):
                    raise ValueError("Rotation must be 90, 180 or 270 degrees.")
                page.rotate(degrees)
            if command == 'compress':
                page.compress_content_streams()
    buffer = io.BytesIO()
    writer.write(buffer)
    write_new(output, buffer.getvalue())
    return len(writer.pages)


def split_pdf(source, output):
    """Write individual PDF pages to a ZIP, without touching originals."""
    from pypdf import PdfWriter
    reader = read_pdf(source)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', compression=zipfile.ZIP_STORED) as archive:
        for index, page in enumerate(reader.pages, 1):
            writer = PdfWriter(); writer.add_page(page)
            part = io.BytesIO(); writer.write(part)
            if buffer.tell() + part.tell() > MAX_BYTES:
                raise ValueError('Split output exceeds 100 MB.')
            archive.writestr(f'page-{index:04d}.pdf', part.getvalue())
    write_new(output, buffer.getvalue())
    return len(reader.pages)


def extract_text(source, output):
    """Extract embedded text only; scanned PDFs require OCR."""
    reader = read_pdf(source)
    parts = []; size = 0
    for index, page in enumerate(reader.pages, 1):
        part = f'--- Page {index} ---\n{page.extract_text() or ""}\n\n'.encode('utf-8')
        size += len(part)
        if size > MAX_BYTES: raise ValueError('Extracted text exceeds 100 MB.')
        parts.append(part)
    write_new(output, b''.join(parts))
    return len(reader.pages)


def ocr(source, output, language='eng'):
    p = checked_file(source)
    if p.suffix.lower() not in {'.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff'}:
        raise ValueError("Choose a supported raster image.")
    if not language or len(language) > 40 or any(c not in 'abcdefghijklmnopqrstuvwxyz_+' for c in language):
        raise ValueError("Invalid OCR language code.")
    exe = shutil.which('tesseract')
    if not exe:
        raise ValueError("Install the free Tesseract OCR program and add it to PATH.")
    # Absolute path cannot be interpreted as an option; no shell is invoked.
    result = subprocess.run([exe, str(p.resolve()), 'stdout', '-l', language], capture_output=True, timeout=120, check=False)
    if result.returncode:
        raise ValueError('OCR failed: ' + result.stderr.decode('utf-8', errors='replace')[:500])
    write_new(output, result.stdout)
    return len(result.stdout)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    merge = sub.add_parser('merge', help='Merge PDFs in input order')
    merge.add_argument('inputs', nargs='+'); merge.add_argument('-o', '--output', required=True)
    for cmd in ('select', 'rotate', 'compress', 'split', 'extract-text'):
        p = sub.add_parser(cmd); p.add_argument('input'); p.add_argument('-o', '--output', required=True)
        if cmd == 'select': p.add_argument('--pages', required=True, help='1-based selection, e.g. 3,1-2')
        if cmd == 'rotate': p.add_argument('--degrees', type=int, choices=[90,180,270], default=90)
    p = sub.add_parser('ocr', help='Extract image text with installed Tesseract'); p.add_argument('input'); p.add_argument('-o','--output',required=True); p.add_argument('--language',default='eng')
    args = parser.parse_args(argv)
    try:
        if args.command == 'ocr': print(f"Wrote {ocr(args.input,args.output,args.language)} bytes to {args.output}")
        elif args.command == 'split': print(f'Wrote {split_pdf(args.input,args.output)} pages to {args.output}')
        elif args.command == 'extract-text': print(f'Extracted text from {extract_text(args.input,args.output)} pages to {args.output}')
        else: print(f"Wrote {pdf_operation(args.command,args.inputs if args.command=='merge' else [args.input],args.output,getattr(args,'pages',None),getattr(args,'degrees',90))} pages to {args.output}")
        return 0
    except (Exception,) as exc:
        print(f"Error: {exc}", file=sys.stderr); return 1


if __name__ == '__main__':
    raise SystemExit(main())

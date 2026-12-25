# FileFlow Studio

**All your file tools. One private workspace.** A free, open-source, browser-first file processing suite. All web processing runs on the device, with no account, API key, file-upload backend, database, or analytics.

> Version **1.1.0** — 48 separate tools; see [test evidence](docs/TESTING.md) and [limitations](#privacy-and-limitations).

**Live site:** https://fileflow-tools.onrender.com/

## Run locally

Requires Node.js 22.13+ (Node 24 recommended). Installation downloads the pinned open-source build dependencies; processing does not use the network.

```powershell
npm.cmd run check
npm.cmd start
```

Open http://127.0.0.1:4174/. Choose a tool, drop files or paste text, run it, and download the new file. Choose Light, Dark, or System from the header. On Windows the `npm.cmd` spelling avoids PowerShell script execution-policy issues.

## 48 web tools

| Category | Tools |
|---|---|
| Images (6) | Compress, resize, convert, crop, rotate/flip, remove metadata |
| PDF (10) | Images to PDF, merge, split, raster compression, rotate, reorder, extract pages, remove pages, extract text, preview |
| Data (16) | CSV↔JSON, deduplicate, clean, XLSX↔CSV, JSON↔XLSX, XML↔JSON, filter rows, sort, remove columns, validation, duplicate detection, JSON tree |
| Text (15) | JSON formatting, word count, case conversion, extractive summary, Markdown preview, diff, replace, remove extra spaces, remove blank lines, text→PDF, text→CSV, Base64 encode/decode, URL encode/decode |
| Automation (1) | Image workflows, with ordered editable steps, format/quality, previews, export/import, named local recipes, and batch execution |

PDF and workbook tools accept bounded queues and have per-file errors, retry, individual downloads, and multi-result ZIP. Image tools support aspect-ratio locking, visual crop (first image; keyboard-accessible coordinates), transparency in PNG/WebP, quality selection, before/after previews, and ZIP outputs. Image and PDF editing workloads run in dedicated workers in supported browsers. PDF.js also uses a worker for PDF rendering and text extraction.

## Optional local desktop companion: PDF editing and OCR

The companion is optional: use it for local image OCR and alternative PDF utilities. They run on your machine, require Python 3.10+ and the free `pypdf` package. OCR also requires the free Tesseract executable and language data installed on PATH. No network is used during processing. Installation may require internet access.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r companion/requirements.txt
.\.venv\Scripts\python.exe companion/studio.py
# Or use individual CLI commands:
.\.venv\Scripts\python.exe companion/fileflow.py merge first.pdf second.pdf -o merged.pdf
.\.venv\Scripts\python.exe companion/fileflow.py select merged.pdf --pages 3,1-2 -o reordered.pdf
.\.venv\Scripts\python.exe companion/fileflow.py rotate first.pdf --degrees 90 -o rotated.pdf
.\.venv\Scripts\python.exe companion/fileflow.py compress first.pdf -o compressed.pdf
.\.venv\Scripts\python.exe companion/fileflow.py ocr scan.png -o text.txt --language eng
```

The desktop companion has seven separate tabs: merge, extract/reorder, split, rotate, compress, PDF-to-text and image OCR. Tkinter is included in standard Windows Python; on Linux install the distribution’s Python Tk package if needed. The CLI also supports `split input.pdf -o pages.zip` and `extract-text input.pdf -o text.txt`. `select` supports extraction and reordering. PDF-to-text extracts embedded text only; it does not OCR scanned PDFs. `compress` compresses page content streams, not embedded images, and may not reduce file size. The companion rejects encrypted PDFs and refuses to overwrite an existing file. Use a separate output filename. Complex PDF forms, annotations, signatures, accessibility tags and bookmarks may not survive page copying; verify results before relying on them. Treat untrusted files with care and keep local dependencies updated.

## Optional self-hosted server API (development branch)

The `upgrade/v2-foundation` branch includes an optional Node HTTP API served by `npm start`. It currently supports streamed PDF rotation and single-page extraction, asynchronous job status, owner-checked downloads and cancellation. Files are written only to isolated ephemeral job directories and removed after successful download, failure or expiry. Sessions and queue state exist only in process memory. A restart interrupts jobs; clients must re-upload. The full browser tool catalogue is not yet exposed through this API.

## Deployment

The existing Render production resource is a static site and remains browser-only; it does not run this API. A separate Render Web Service would be required to host the development-branch API. No service has been provisioned and no deployment has been performed. Generated library assets are assembled at build time (not committed); browser dependencies are served from the same origin. GitHub Pages deployment via Actions is also supported under a repository subpath.

## Architecture

- `site/catalog.js` — tool registry and navigation.
- `site/core.js`, `data.js`, `advanced-data.js` — bounded pure transforms, workflow schema, safe names, ZIP, CSV and text utilities.
- `site/image.js`, `image-worker.js`, `processing.js` — canvas transforms and isolated processing.
- `site/pdf.js`, `pdf-tools.js`, `pdf-client.js`, `pdf-edit-worker.js` — image PDF writer, PDF editing/rendering, extraction.
- `site/workbook.js` — bounded values-only OOXML conversion, no formula evaluation.
- `site/tool.js`, `advanced.js` — tool workspaces, queues and previews.
- `scripts/build.mjs` — separate HTML, dependency bundling, versioned offline cache; `site/vendor` generated.
- `companion/` — optional Python CLI and desktop app.
- `tests/` — Node regression and real browser integration suites.

## Test

```sh
npm run check
python -m pip install -r companion/requirements.txt -r tests/requirements.txt
python -m playwright install chromium
python tests/browser_smoke.py
python tests/advanced_browser.py
python -m unittest discover -s tests -p 'test_*.py'
```

See [docs/TESTING.md](docs/TESTING.md). Generated pages are version-controlled; rebuild after changing templates. Tests use synthetic input and independently parse generated outputs.

## Privacy and limitations

- The existing production static site has no upload endpoint, tracking, accounts or external scripts. The optional development-branch API accepts PDF uploads only when self-hosted; it does not add accounts or permanent file storage. Ordinary static asset requests reach the host. Local storage holds theme, recently used tool IDs, and explicitly saved recipes only; no selected files. Static service worker caches only app assets. Browser cache can be evicted.
- Static JPEG, PNG, WebP: 64 MiB per file, 100 MP input, 36 MP output canvas, 50 files / 200 MiB per batch. Large or malformed documents can still exhaust device memory. JPEG flattens alpha to white; re-encoding strips original EXIF but does not anonymize visual content.
- PDF: 32 MiB per file, 100 pages per input, up to 20 files / 100 MiB input batch. Editing may not preserve forms, annotations, outlines, signatures or document-wide metadata. Compression rasterizes pages (destroys searchable text, hyperlinks, forms and signatures) and may increase size. Scanned PDF text extraction requires OCR separately. Encrypted PDF unsupported.
- Text: UTF-8, 2 MiB input; output bounded to 16 MiB. CSV uses comma-delimited unique headers. CSV formula protection is on by default. Text-to-PDF supports Latin-script characters in the standard font.
- XLSX: first worksheet, stored or cached values only, up to 16 MiB compressed / 100,000 cells. Exports use string cells to preserve values without formula execution. Excel date serials, styling, formulas, charts and other sheets are not preserved. JSON to spreadsheet expects flat objects. XML representation is structural, not a lossless arbitrary XML round-trip. Markdown previews exclude remote images, links and active HTML.
- Offline requires a successful initial cache installation in a supported browser. Compatibility is bounded by browser/device memory, canvas support, and PDF/font support. No guarantee of universal document or browser compatibility.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Apache-2.0; see [LICENSE](LICENSE). Bundled dependencies include their license notices.

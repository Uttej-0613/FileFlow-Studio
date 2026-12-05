# FileFlow Studio

**Everyday file tools, without uploads.** An independent, free, open-source, local-first workspace with a clean, separate page for each activity. No account, paid API, database, backend service or npm dependency is required for the web application.

> Release: **1.0.0** — initial scoped source release; hosted and cross-browser verification remains pending. See [test evidence](docs/TESTING.md) and [limitations](#limitations).

## Start here

Requires Node.js 20 or later. On Windows, use `npm.cmd` if PowerShell blocks npm scripts.

```powershell
npm.cmd test
npm.cmd start
```

Open <http://127.0.0.1:4174/>. Choose a tool, select files or paste text, run it, then download the output. Try sample inputs without using personal files. Use the Theme selector to choose Light, Dark or System; the preference is saved in local storage when available. The local server uses port 4174. Refresh after updating. Original files are never overwritten by the web application.

## Web tools

| Category | Separate tool pages |
|---|---|
| Images | Compress, resize, convert, crop, rotate/flip, remove original metadata |
| PDF | Images to PDF (ordered A4 image pages, resolution presets, explicit partial export) |
| Data | CSV to JSON, JSON to CSV, deduplicate CSV, clean CSV |
| Text | JSON formatter, word counter, case conversion, extractive summary |
| Automation | Ordered image steps, workflow JSON export/import, batch processing |

PNG, JPEG and WebP are supported for raster processing. Image outputs can be downloaded individually or as a ZIP. Images to PDF automatically fits each image to 1600, 3000 or 4800 pixels on the longest side, without cropping. If any image fails, no PDF is generated unless the user explicitly opts into exporting only valid pages. Image workflows use the original version-1 JSON schema, extended with crop. No generative AI model is included; the extractive summary uses a deterministic word-frequency heuristic.

## Optional local desktop companion: PDF editing and OCR

These are local desktop and command-line features, not hosted web tools. They run on your machine, require Python 3.10+ and the free `pypdf` package. OCR also requires the free Tesseract executable and language data installed on PATH. No network is used during processing. Installation may require internet access.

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

## Free deployment

1. Create a **public** GitHub repository named `FileFlow-Studio` and push the source to `main`.
2. In repository Settings → Pages, select **GitHub Actions** as the source.
3. Wait for the **Tests** workflow to pass. Then manually run **Deploy static site** from the Actions tab. It runs unit checks and publishes `site/`.
4. Open the URL displayed in the deployment result. The expected project URL for the original maintainer is `https://uttej-0613.github.io/FileFlow-Studio/` (not verified live).

GitHub Pages and public-repository Actions are subject to GitHub's usage limits and terms. No paid service is required by this design. This project is independent of other projects with similar names; no affiliation is claimed. The browser uses its own memory and CPU. A PWA manifest and service worker are provided for hosted offline caching (disabled on localhost for development); actual offline and installation behavior must be validated in target browsers. The local Node server is an offline fallback.

## Architecture

```
site/             Generated separate HTML pages, CSS and ES modules
  tools/          One HTML page per activity
  catalog.js      Tool registry
  core.js         Workflow schema, names, limits, ZIP writer
  image.js        Browser canvas transformations
  pdf.js          Image-only PDF writer
  data.js         CSV, JSON and text functions
  tool.js         Tool-specific controls and local processing
  theme.js        Shared light/dark/system theme
  sw.js           Static asset cache (never caches selected files)
scripts/build.mjs Generates the HTML pages and service worker
companion/        Optional Python PDF/OCR desktop app and CLI
tests/            Node unit tests, Python companion tests, Chromium smoke tests
.github/workflows CI and Pages deployment
```

The application uses only relative URLs, so it works under a GitHub Pages project subpath. Generated pages are checked into source control. Run `npm run build` after changing the catalog or templates.

## Tests

```sh
npm run check
python -m pip install -r companion/requirements.txt -r tests/requirements.txt
python -m playwright install chromium
python -m unittest discover -s tests -p 'test_*.py'
# On Linux with Xvfb, exercise the desktop GUI too:
xvfb-run -a python -m unittest discover -s tests -p 'test_*.py'
python tests/browser_smoke.py
```

The browser suite checks sample inputs, actual encoded output bytes, malformed input, ZIP collisions, workflow import/export and mobile layout. See [test evidence](docs/TESTING.md) for the precise test environment and unverified cases. The optional `--injected` mode is useful in restricted browser environments but does not validate real navigation, CSP, or service workers.

## Privacy and limitations

- No analytics, file upload endpoint, external scripts or account. Static hosting still receives normal page requests.
- Images: 64 MiB each, 50 files, 200 MiB total input/output. Input headers are checked before decoding (100 MP, 32,768 px maximum side); output canvases fit within 36 MP and 8192 px maximum side. Large images are decoded one at a time, then resized as needed. Extremely large or malformed images can still exhaust browser resources. Animated PNG and WebP are rejected. JPEG, PNG and WebP only; RAW, HEIC and TIFF are not supported.
- Compression is best-effort, not a guaranteed target file size. PNG output is lossless. JPEG flattens transparency to white. Re-encoding does not guarantee anonymity.
- CSV: UTF-8, comma-delimited, unique headers, 2 MB input, 50,000 rows, 1,000 columns. JSON-to-CSV accepts flat scalar records. Spreadsheet formula protection is enabled by default and can alter cell text; review before opening in a spreadsheet.
- Images-to-PDF is image-only, not searchable OCR. Full browser PDF editing, local browser OCR, generative AI, Excel editing, native desktop installers and plugin SDK are not implemented.
- Offline service worker, real hosted navigation, cross-browser compatibility, screen-reader testing and security review remain outstanding verification tasks. No claim of exhaustive file-format or input coverage.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Contributions should preserve the local-first design and include tests for valid and invalid input. Apache-2.0 license; see [LICENSE](LICENSE).

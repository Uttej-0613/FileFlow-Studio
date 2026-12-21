# FileFlow 1.1.0 release qualification

Tests run against the application served over loopback HTTP, with real browser navigation, ES module loading, content security policy, browser workers, local storage, and download behavior.

Environment: Linux, Node 24.24.0, Python 3.12.16, Playwright, Chromium 158, Firefox 153, pypdf, Pillow, openpyxl. Fixtures are synthetic; no personal files are used.

| Suite | Result |
|---|---|
| Node unit / integration and HTTP asset checks | 43 passed |
| Chromium original browser regression | 34 passed |
| Firefox original browser regression | 34 passed |
| Chromium advanced browser suite | 43 passed |
| Firefox advanced browser suite | 43 passed |
| Python companion regression | 13 passed, 1 skipped (desktop display unavailable) |
| npm production dependency audit | 0 known vulnerabilities reported at test time |

The browser suites exercise **all 48 tools**. PDF outputs are reopened with pypdf, workbooks with openpyxl, images with Pillow, ZIPs with Python zipfile, and text/JSON/CSV with independent assertions. The original suite covers a generated 8256 × 5504 JPEG (~45.4 MP), image-to-PDF, resize, conversion, crop, transparency, invalid files, partial PDF export, duplicate names, workflow import/export, theme persistence and mobile layout.

Advanced checks cover the 32 new tool pages, malformed PDF retry with retained successful results, DTD rejection, sanitized Markdown, saved workflows and step previews, aspect lock, visual crop, featured workflow, mismatched image MIME rejection, recent history, and 375/768/1440 px layouts. Offline PDF text and Excel export are checked after service-worker activation with the browser network disabled. Real browser requests are monitored to verify that processing generates no external HTTP requests or non-GET requests.

Reproduce:

```sh
npm run check
python -m pip install -r companion/requirements.txt -r tests/requirements.txt
python -m playwright install chromium firefox
python tests/browser_smoke.py
python tests/advanced_browser.py
python tests/browser_smoke.py --browser firefox
python tests/advanced_browser.py --browser firefox
python -m unittest discover -s tests -p 'test_*.py'
```

Not exhaustively verified: Safari/iOS, physical mobile hardware, screen readers, all malformed or encrypted document variants, very low-memory devices, and arbitrary PDF compression ratios. This is a scoped web release, not a formal security certification. See README for supported formats and known limitations.

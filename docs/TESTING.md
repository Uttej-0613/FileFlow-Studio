# 1.0.0 source release — test evidence

Environment: Linux, Node 22.16.0, Python 3.13.5, pypdf 5.9.0, system Chromium, Playwright, Pillow, Tesseract and Xvfb. These tests were run on the source release, not a public deployment.

| Suite | Result |
|---|---|
| Node tests (including real loopback HTTP static asset checks) | 35 passed |
| Python PDF, OCR and desktop tests (Xvfb) | 14 passed |
| Chromium DOM integration (injected HTML/CSS/JS) | 34 passed |

All 16 web tool pages are exercised with sample input and actual output-byte validation. Regression checks include a generated 8256 × 5504 (45.4 MP) JPEG: PDF parsed by pypdf, resize and safe-canvas conversion decoded with Pillow, crop at original coordinates, opt-in partial PDF export, WebP input, and light/dark/system themes. Additional tests cover CSV/JSON expansion limits, HTTP asset bytes, method restrictions, PDF splitting and extraction of embedded text, actual Tesseract recognition, and the desktop merge button producing a readable PDF. The desktop tabs use the same tested companion functions. The user's original DSC_7097.JPG was not available.

The normal HTTP Chromium test was attempted and blocked by the environment (`ERR_BLOCKED_BY_ADMINISTRATOR`). The injected suite does not validate actual HTTP browser navigation, CSP, module loading, persistent theme across real page loads, service workers or OS download behavior. Static HTTP checks are separate. The CI workflow runs normal HTTP Chromium tests after publication. Hosted offline/update behavior, Windows and other browser compatibility, accessibility, resource-exhaustion and security review are still outstanding. The 1.0.0 number denotes the initial scoped source release, not certification of production readiness or exhaustive format coverage. The hosted site does not include PDF editing or OCR; the optional local companion does. No native installers or generative AI model are included.

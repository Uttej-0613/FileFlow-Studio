# Changelog

## 1.1.0 — Browser-first workspace expansion

- 48 dedicated, searchable tool pages (32 additions); restrained responsive light/dark interface, popular tools, recent history, featured workflows, and privacy/help information.
- Local PDF merge, split, rotation, extraction, reorder, removal, raster compression, embedded text extraction, and page preview.
- XLSX/CSV/JSON, structured XML conversion, CSV operations, JSON tree, Markdown, diff, text transforms and UTF-8 encoders.
- Enhanced image batching, optional aspect lock, visual crop, before/after previews, workflow step previews, named local recipes and ZIP downloads.
- Dedicated image/PDF editing workers, bounded queues, format checks, safe preview rendering, versioned offline asset cache, and no file-upload backend.
- Expanded unit and actual browser integration tests, independently validated output files, privacy and offline checks. See docs/TESTING.md.

## 1.0.0 — initial scoped source release

- 16 dedicated browser tools with light, dark and system themes, local image workflows, image-to-PDF and text/data processing.
- Optional desktop companion with seven tabs for PDF merge, extract/reorder, split, rotate, compress, embedded text extraction and image OCR. CLI remains available.
- High-resolution JPEG regression coverage and explicit partial PDF export.
- Bounded CSV/JSON expansion, scoped offline cache, real static HTTP checks, companion and OCR regression tests.
- Public repository CI and manual GitHub Pages deployment configuration.

See docs/TESTING.md for verified results and outstanding checks. This release does not include browser PDF editing, native installers, generative AI, or arbitrary file format conversion.

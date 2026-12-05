# Remaining release acceptance checks

Run in Chrome/Edge, Firefox and Safari on target operating systems. Record browser version, OS, expected and actual behavior.

- Run the normal HTTP browser suite and verify direct links and refresh on the GitHub Pages project subpath.
- Confirm all 16 tool pages load with the real CSP and no external requests for file processing.
- Verify browser downloads using the operating system's file manager, including ZIP extraction and PDFs.
- On the hosted HTTPS site, wait for the service worker to finish caching; go offline and reopen the directory and each tool. Test update and storage eviction.
- Test malformed files, unusually large decoded images, cancellation, 50-file batches and repeated processing on low-memory devices.
- Test keyboard navigation, screen readers, contrast and narrow screens. Check that the chosen theme persists after navigation and reload.
- Test the optional companion on Windows and Linux with varied real-world PDFs and OCR samples.
- Review dependency security and confirm the public deployment and documentation.

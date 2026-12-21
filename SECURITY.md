# Security

FileFlow processes selected files locally. There is no upload API. The local development server binds to loopback only. The optional companion uses local Python and Tesseract; keep those tools patched. Untrusted files can still exploit decoder/parser bugs or exhaust memory. Do not use the application as a high-assurance document sanitization tool. PDF page editing does not guarantee removal of embedded actions or annotations. The browser UI never executes spreadsheet formulas or PDF JavaScript and strips active Markdown HTML. PDF/image workloads are capped but decoder bugs and memory exhaustion remain possible.

Report suspected vulnerabilities privately via GitHub's security reporting feature if enabled, or contact the repository maintainer without including sensitive file contents. Include reproduction steps and affected version. Do not post exploitable details in public issues before a fix is available.

# Multi-user processing implementation checkpoint

Branch: `upgrade/v2-foundation`

## Implemented in this branch

- Configurable per-file and batch policy limits, per-session pending-job limit, global active-job limit, CPU-intensive concurrency limit, independent concurrent upload cap, bounded queue and queue-wait timeout.
- Streaming raw HTTP PDF uploads with actual byte counting, Content-Length early rejection, interrupted-upload cleanup, PDF signature checks and private file permissions.
- Anonymous in-memory sessions using cryptographically random tokens in HttpOnly, SameSite=Strict cookies; SHA-256 session ownership binding.
- Owner-checked job status, download and cancellation routes. Cross-session access returns 404.
- Real PDF conversion worker thread supporting page rotation and single-page extraction. Worker threads are terminated after completion/cancellation and have V8 heap limits.
- Memory-aware scheduler using process RSS and cgroup memory when available; CPU concurrency, timeouts, cancellation, queue backpressure and retry responses.
- Streaming PDF downloads with Content-Disposition and no-store headers.
- Per-job ephemeral directories; cleanup on upload failure, conversion failure, cancellation, successful download, TTL expiry and startup cleanup.
- In-memory job/session state only. No database, Redis, object storage, durable queue, accounts or permanent user-file storage.
- Integration tests authored for four independent HTTP clients with real small/large PDFs, actual worker conversions, per-user isolation, one-user failure, queue backpressure, health responsiveness, interrupted uploads, cancellation and expiry. Tests emit process RSS, CPU, queue latency, conversion duration and failure-rate diagnostics.

## API currently supported

- `GET /api/session`
- `GET /api/health`
- `POST /api/jobs/pdf-rotate?angle=90`
- `POST /api/jobs/pdf-extract-page?page=1`
- `GET /api/jobs/:jobId`
- `GET /api/jobs/:jobId/download`
- `DELETE /api/jobs/:jobId`

The API currently accepts one PDF per job. It does not yet implement multipart multi-file batch conversion, PDF merge, image conversion, or server-side execution for the rest of the browser tool catalogue.

## Not yet verified / remaining

- Latest GitHub Actions results for the current branch must complete successfully. Earlier workflow runs were still in progress/queued while the worker lifecycle and API tests were being corrected; do not treat those as passing.
- Four-client tests run in CI/local infrastructure only. Four-user capacity is not verified against the actual Render Web Service plan.
- Host-level CPU/RAM, deployed peak RSS, real deployment p50/p95 queue wait and conversion duration, throughput and failure rate remain unmeasured.
- Cross-device browser acceptance (Windows/Chrome, macOS/Safari or Chrome, Android/Chrome, iPhone/Safari) remains outstanding.
- Production Render is still a static site. A separate Web Service is required for this API. No service was provisioned and no deployment was performed.
- A single API instance is required because sessions and queue state are in memory. Horizontal scaling requires shared coordination and would need a separate design review.

## Release gate

Do not claim four-user production capacity until all real-file CI tests pass and the same test suite passes against the actual deployed service configuration with measured resource and latency results. Keep production `main` untouched until explicit approval.

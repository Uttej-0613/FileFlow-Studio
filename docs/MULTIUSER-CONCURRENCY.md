# Multi-user processing and backpressure

Status: a real streaming single-PDF HTTP API now exists on the development branch for PDF rotation and single-page extraction. It uses the in-process scheduler, a worker-thread conversion engine, session-bound job ownership, ephemeral per-job directories, and streaming HTTP downloads. Automated integration tests exercise four independent clients and real PDF conversions. **This is not production or Render capacity verification.**

## API contract
- `GET /api/session` creates an anonymous, in-memory session and sets an HttpOnly, SameSite=Strict cookie. No account or persisted session exists.
- `POST /api/jobs/pdf-rotate?angle=90` streams one `application/pdf` request body to ephemeral disk; angle accepts 90, 180 or 270.
- `POST /api/jobs/pdf-extract-page?page=1` streams one PDF and extracts one page.
- `GET /api/jobs/:jobId` returns status only to the owning session. Upload requests return `202 Accepted`; clients poll this route for `queued`, `processing`, `completed`, `failed` or `cancelled`.
- `GET /api/jobs/:jobId/download` streams the result only to the owning session, then deletes the job directory after a successful response.
- `DELETE /api/jobs/:jobId` cancels queued or active work only for the owning session; active worker threads are terminated.
- Mutating requests require a same-origin Origin and `X-FileFlow-Request: 1`; there is no cross-origin CORS allowance.

This milestone deliberately exposes only operations implemented by the server conversion worker. It does not pretend that the full browser tool catalogue is server-enabled. Batch/multi-file merge and image conversion endpoints remain future work.

## Resource limits
| Setting | Default |
|---|---:|
| Maximum file | 32 MiB |
| Maximum files per batch (policy) | 5 |
| Maximum batch bytes | 64 MiB |
| Pending jobs per session | 2 |
| Global active jobs | 4 |\n| Concurrent streaming uploads | 4 |\n| Queue wait timeout | 30 seconds |
| CPU-intensive active jobs | 2 |
| Waiting queue | 16 |
| Processing timeout | 120 seconds |
| Minimum free memory to dispatch | 96 MiB |
| Maximum process RSS before pausing dispatch | 384 MiB |
| Result retention after conversion | 15 minutes |

No limit was increased for this milestone. Large uploads are streamed to disk; the PDF library itself requires a bounded in-memory document buffer during conversion, so per-file limits and CPU concurrency remain important.

## Privacy and cleanup
No database, Redis, object storage, permanent user-file storage, accounts, file history or durable queue. This in-memory session and job model requires one API instance; do not horizontally scale it without introducing shared coordination (which would change the no-persistent-storage design). Uploaded files and outputs live in unique directories under an application-owned ephemeral temp root. Successful downloads delete the directory; failed jobs delete their files; abandoned completed results expire; process restarts lose sessions and jobs. Users must re-upload interrupted work. Job IDs alone are not authorization: every status/download checks the owning session hash. Unknown or cross-session jobs return 404.

## Measurements and release gate
The automated API test creates real PDFs, streams mixed small/large files from four independent HTTP clients, runs worker-thread conversions, verifies downloads and ownership isolation, and emits a test diagnostic with input sizes, wall time, process peak RSS, CPU, queue wait and conversion duration metrics. Additional tests cover invalid input isolation, owner-only cancellation, oversized uploads, real queue backpressure and server responsiveness. These are local/CI integration measurements, not Render measurements.

Before claiming four-user capacity, run the same suite against the actual Render Web Service plan and record host CPU/RAM, peak RSS, queue wait p50/p95, conversion duration p50/p95, throughput, failure rate, queue overload and restart behavior. The current production Render resource remains a static site and has no server-side CPU/RAM. No production deployment or paid service provisioning is performed by this branch change.

# Multi-user processing architecture (mandatory v2 requirement)

Status: architecture and security-policy foundation committed; API, durable queue, object storage, worker, and end-to-end load tests remain implementation work. This document does not claim that concurrent server processing is live.

## Existing deployment constraint

The current `fileflow-tools` production resource is a free Render Static Site publishing `site/`. Static sites have no server-side compute. The Render workspace currently has no Postgres or Key Value resource. The static service must remain unchanged while the backend is built separately.

## Target architecture

- **Static frontend:** retain browser-only tools and add an explicit server-assisted workflow with consent and clear upload disclosure.
- **API web service:** Node.js service for anonymous session creation, multipart uploads, job status, and authorized downloads.
- **Identity:** independent anonymous browser session backed by a 256-bit random token in a Secure, HttpOnly, SameSite cookie. Persist only SHA-256 token hashes. A device/browser gets its own session.
- **Durable job state and queue:** PostgreSQL with a PostgreSQL-backed queue (pg-boss). This avoids a second Redis/Valkey dependency and permits queue recovery from durable state.
- **Temporary binary storage:** private S3-compatible object storage (Cloudflare R2 or equivalent), random object keys, no public bucket, short-lived download authorization, and explicit lifecycle deletion. Do not use the web process filesystem as shared storage: API and worker instances do not share ephemeral files.
- **Worker:** separate Render background worker consuming durable jobs. It validates state, downloads only the job's private input object, processes within hard time/resource limits, writes a private result object, updates status, and removes temporary input/output objects at expiry.
- **Recovery:** on startup, reconcile stale `processing` jobs to retryable state; queue delivery is idempotent by job ID; retries are bounded; terminal jobs expire and cleanup is repeatable.
- **Authorization:** every status and download query is scoped by both opaque job ID and authenticated session hash. Random IDs are defense-in-depth, never a substitute for ownership checks.

## Initial resource limits (configurable)

| Limit | Initial default |
|---|---:|
| Maximum upload per file | 32 MiB |
| Maximum files per batch | 5 |
| Maximum aggregate batch size | 64 MiB |
| Concurrent jobs per session | 2 |
| Global active jobs | 8 |
| Waiting queue depth | 40 |
| Processing timeout | 120 seconds |
| Session lifetime | 7 days |
| Result retention | 15 minutes |

These are conservative initial controls, not a measured capacity claim. Actual safe limits must be reduced or raised only after load tests on the selected Render compute plans and storage provider.

## Security requirements

- No user-supplied path becomes a storage key or filesystem path.
- Validate extension and file signature; format parsers must validate container structure (a ZIP signature alone does not prove DOCX).
- Reject unsupported types and malformed files before enqueueing.
- Never log file contents, session tokens, object URLs, or raw user filenames.
- API returns generic errors with a correlation/job ID; detailed stack traces remain server-side and redacted.
- Download endpoints perform an ownership check before streaming or issuing a short-lived signed URL.
- Rate-limit session creation, uploads, status polling, and downloads.
- Enforce aggregate upload size, per-session active jobs, global active jobs, queue depth, timeouts, worker concurrency, and memory-safe parser limits.
- Use a private bucket and lifecycle rules as a backstop; application cleanup remains authoritative and repeatable.
- Use TLS in transit and encryption at rest from the storage provider.

## Cross-device behavior

Each browser/device has an independent session cookie. A job belongs only to the session that created it. A job ID copied to another device or session must return the same non-disclosing not-found response as an unknown ID. Cross-device job sharing is not enabled in the initial anonymous model.

## Required acceptance tests

1. Four separate sessions upload distinct files concurrently.
2. Four jobs are accepted and processed concurrently within configured limits.
3. A batch upload overlaps with independent single-file jobs.
4. A deliberately failing job does not fail or block other jobs.
5. Two independently authorized result downloads complete simultaneously.
6. Session A cannot read, cancel, or download Session B's job by guessing/changing an ID.
7. Restart during processing recovers or safely retries without cross-user result assignment.
8. Queue saturation returns HTTP 429/503 with a retry hint; API remains healthy.
9. Test on Windows/Chrome, macOS/Safari or Chrome, Android/Chrome, and iOS/Safari.
10. Record p50/p95 processing latency, queue wait, throughput, CPU, peak RSS, and failure rate. Report the exact tested concurrency and input corpus.

## Render deployment plan

Provision a separate API web service and background worker in the Singapore region, plus PostgreSQL and private object storage. Do not repoint the production static site. Render's free web service is 0.1 CPU / 512 MB, while a background worker uses a paid compute plan (minimum 0.5 CPU / 512 MB in the current plan catalog). Static sites have no compute plan. Database, worker, and object-storage costs must be reviewed before provisioning; no paid resources are created as part of this code-only foundation.

## Release gate

The release is blocked until the full acceptance suite passes and measured capacity is reported. Four users is the initial acceptance target, not a claim of unlimited capacity.

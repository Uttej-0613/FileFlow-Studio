# Multi-user processing implementation checkpoint

The first code foundation is committed in `server/` and covered by `tests/concurrency-foundation.test.mjs`.

Implemented and unit-tested in this checkpoint:
- cryptographically random 256-bit session tokens and job identifiers;
- one-way session-token hashing;
- safe display filename normalization and server-generated private object-key construction;
- initial configurable upload, batch, queue, per-session concurrency, global concurrency, timeout, and retention limits;
- upload signature/extension matching for the initially accepted PDF, PNG, JPEG, WebP, and DOCX families;
- batch size and capacity policy decisions;
- explicit job-state transition validation.

Not implemented yet:
- HTTP API and anonymous-session cookie lifecycle;
- persistent Postgres job/session tables and durable pg-boss queue;
- private object-storage integration and lifecycle cleanup;
- worker conversion handlers and retry/restart reconciliation;
- frontend upload consent/status/download flow;
- four-session integration and load tests;
- Render service provisioning and deployment.

Do not describe this checkpoint as a functioning multi-user backend. The acceptance requirement remains open until all listed components and end-to-end tests pass.

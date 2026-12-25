# Multi-user processing and backpressure

Status: resource policy, in-process bounded scheduler, metrics and isolated temporary-directory helper are implemented on the development branch. HTTP upload/download, actual conversions, browser flow and deployed load tests are not implemented. Four-user production capacity is NOT verified.

## No permanent file storage
No accounts, user folders, history, database, Redis, object storage or durable queue. Large-file processors may use unique per-job directories on ephemeral service disk. Delete scratch data after processing/download or expiry. On process restart, in-memory sessions/jobs are lost and scratch files may disappear; users receive an interruption response and must re-upload. No durable retry is promised. Every future status/download route must check both opaque job ID and owning anonymous session capability.

## Initial environment-configurable limits
| Setting | Default |
|---|---:|
| Maximum file | 32 MiB |
| Maximum files per batch | 5 |
| Maximum batch bytes | 64 MiB |
| Pending jobs per session | 2 |
| Global active jobs | 4 |
| CPU-intensive active jobs | 2 |
| Waiting queue | 16 |
| Processing timeout | 120 seconds |
| Minimum free memory to dispatch | 96 MiB |
| Maximum process RSS before pausing dispatch | 384 MiB |
| Result/scratch retention target | 15 minutes maximum |

These are guardrails, not a measured host-capacity claim.

## Backpressure and memory
The scheduler enforces per-session pending limits, global active limits, a bounded waiting queue and a separate CPU-intensive concurrency limit. Queue-full and per-session rejections are explicit and include a retry hint. Dispatch pauses when free memory is below its reserve or process RSS exceeds its ceiling, then rechecks periodically. Timed-out processors receive an AbortSignal. A processor that ignores cancellation continues occupying its slot until it actually exits.

The future HTTP handler must count streamed bytes as chunks arrive; never trust client Content-Length or declared file size alone. Stream large uploads to isolated ephemeral job directories instead of buffering entire files. Use streaming converters and bounded parser/output limits. Validate completely before enqueueing. Never derive a filesystem path from a user filename.

## Metrics
The scheduler reports active/queued counts, peak observed RSS, accepted/rejected/completed/failed/timed-out totals, average queue wait and duration, approximate process CPU p50/p95, and a current memory snapshot. These are code-level process metrics; host CPU and real conversion latency must be measured on the deployed service.

## Interruption and cleanup
There is no persistent queue. Restart loses in-flight and queued jobs. Unknown jobs after restart must be treated as interrupted/expired and the user must re-upload. Stale temp-directory cleanup and download/TTL cleanup still need API integration. Cleanup must only remove application-owned directories.

## Tests and release gate
Automated tests simulate four independent sessions with mixed small/large declared byte sizes, plus session limits, queue saturation, memory-pressure deferral, timeout cancellation and temp-directory isolation. These are scheduler simulations, NOT actual multipart uploads or conversion benchmarks.

Before claiming four-user capacity, implement streaming HTTP upload/download, real conversion handlers, anonymous session ownership checks and run four independent clients against the actual deployed service configuration. Record peak RAM/RSS, host CPU, queue wait p50/p95, conversion duration p50/p95, throughput and failure rate. Include restart, cross-session isolation, overload and download cleanup tests.

## Render deployment
Production FileFlow is currently a static site with no server-side CPU/RAM. It remains unchanged. This branch does not provision or deploy an API service. Server-assisted conversion requires a separate measured API service using ephemeral disk. Browser-local tools continue to run on the user's device.
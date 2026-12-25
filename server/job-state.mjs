const transitions = Object.freeze({
  queued: new Set(["processing", "cancelled", "failed"]),
  processing: new Set(["completed", "retry_wait", "failed"]),
  retry_wait: new Set(["queued", "failed"]),
  completed: new Set(["expired"]),
  failed: new Set(["expired"]),
  cancelled: new Set(["expired"]),
  expired: new Set(),
});

export function canTransition(from, to) {
  return Boolean(transitions[from]?.has(to));
}

export function assertTransition(from, to) {
  if (!canTransition(from, to)) {
    throw new Error(`Invalid job state transition: ${from} -> ${to}`);
  }
  return to;
}

export function isTerminal(state) {
  return ["completed", "failed", "cancelled", "expired"].includes(state);
}

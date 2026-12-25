const integer = (name, fallback, min, max) => {
  const raw = process.env[name];
  const value = raw === undefined || raw === "" ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
};

export const limits = Object.freeze({
  maxUploadBytes: integer("FILEFLOW_MAX_UPLOAD_BYTES", 32 * 1024 * 1024, 1, 256 * 1024 * 1024),
  maxBatchFiles: integer("FILEFLOW_MAX_BATCH_FILES", 5, 1, 20),
  maxBatchBytes: integer("FILEFLOW_MAX_BATCH_BYTES", 64 * 1024 * 1024, 1, 512 * 1024 * 1024),
  perUserConcurrentJobs: integer("FILEFLOW_PER_USER_CONCURRENT", 2, 1, 10),
  globalConcurrentJobs: integer("FILEFLOW_GLOBAL_CONCURRENT", 8, 1, 100),
  maxQueuedJobs: integer("FILEFLOW_MAX_QUEUED", 40, 1, 1000),
  processingTimeoutMs: integer("FILEFLOW_JOB_TIMEOUT_MS", 120_000, 1_000, 30 * 60 * 1000),
  sessionTtlSeconds: integer("FILEFLOW_SESSION_TTL_SECONDS", 7 * 24 * 60 * 60, 300, 30 * 24 * 60 * 60),
  resultTtlSeconds: integer("FILEFLOW_RESULT_TTL_SECONDS", 15 * 60, 60, 24 * 60 * 60),
});

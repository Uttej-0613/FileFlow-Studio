const signatures = [
  {mime: "application/pdf", ext: ".pdf", test: b => b.length >= 5 && b.subarray(0, 5).toString("ascii") === "%PDF-"},
  {mime: "image/png", ext: ".png", test: b => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))},
  {mime: "image/jpeg", ext: ".jpg", test: b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff},
  {mime: "image/webp", ext: ".webp", test: b => b.length >= 12 && b.subarray(0,4).toString("ascii") === "RIFF" && b.subarray(8,12).toString("ascii") === "WEBP"},
  {mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: ".docx", test: b => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04},
];

export function detectUploadType(header, filename) {
  if (!Buffer.isBuffer(header) || header.length < 4) return null;
  const ext = (filename.match(/\.[^.]+$/)?.[0] || "").toLowerCase();
  return signatures.find(s => s.ext === ext && s.test(header))?.mime ?? null;
}

export function validateBatch(files, limits) {
  if (!Array.isArray(files) || files.length === 0) return {ok: false, code: "EMPTY_BATCH"};
  if (files.length > limits.maxBatchFiles) return {ok: false, code: "BATCH_FILE_LIMIT"};
  let total = 0;
  for (const file of files) {
    if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > limits.maxUploadBytes) {
      return {ok: false, code: "FILE_SIZE_LIMIT"};
    }
    if (!file.detectedMime) return {ok: false, code: "FILE_TYPE_MISMATCH"};
    total += file.size;
    if (total > limits.maxBatchBytes) return {ok: false, code: "BATCH_SIZE_LIMIT"};
  }
  return {ok: true, totalBytes: total};
}

export function checkCapacity({userActive, globalActive, queued}, limits) {
  if (userActive >= limits.perUserConcurrentJobs) return {ok: false, code: "USER_CONCURRENCY_LIMIT"};
  if (globalActive >= limits.globalConcurrentJobs) return {ok: false, code: "GLOBAL_CAPACITY_FULL"};
  if (queued >= limits.maxQueuedJobs) return {ok: false, code: "QUEUE_FULL"};
  return {ok: true};
}

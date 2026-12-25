import test from "node:test";
import assert from "node:assert/strict";
import {createOpaqueId, createOpaqueToken, hashToken, privateObjectKey, safeFilename} from "../server/security.mjs";
import {checkCapacity, detectUploadType, validateBatch} from "../server/policy.mjs";
import {assertTransition, canTransition, isTerminal} from "../server/job-state.mjs";

const limits = {maxUploadBytes: 1024, maxBatchFiles: 5, maxBatchBytes: 4096, perUserConcurrentJobs: 2, globalConcurrentJobs: 4, maxQueuedJobs: 10};

test("session tokens and job identifiers are unpredictable and unique", () => {
  const tokens = new Set(Array.from({length: 1000}, createOpaqueToken));
  const ids = new Set(Array.from({length: 1000}, createOpaqueId));
  assert.equal(tokens.size, 1000);
  assert.equal(ids.size, 1000);
  assert.ok([...ids].every(id => /^[A-Za-z0-9_-]{43}$/.test(id)));
});

test("session secrets are stored as one-way hashes", () => {
  const token = createOpaqueToken();
  assert.notEqual(hashToken(token), token);
  assert.equal(hashToken(token), hashToken(token));
  assert.throws(() => hashToken("short"));
});

test("object keys are private, job-scoped and reject path injection", () => {
  const id = createOpaqueId();
  assert.equal(privateObjectKey(id, "input"), `temporary/${id}/input`);
  assert.throws(() => privateObjectKey("../other-user", "input"));
  assert.throws(() => privateObjectKey(id, "public"));
});

test("uploaded filenames are reduced to safe display names", () => {
  assert.equal(safeFilename("../../secret.pdf"), "secret.pdf");
  assert.equal(safeFilename(".."), "upload");
  assert.ok(!safeFilename("x\u0000.pdf").includes("\u0000"));
});

test("file signatures must match their declared extension", () => {
  assert.equal(detectUploadType(Buffer.from("%PDF-1.7"), "a.pdf"), "application/pdf");
  assert.equal(detectUploadType(Buffer.from("%PDF-1.7"), "a.png"), null);
  assert.equal(detectUploadType(Buffer.from("MZ\u0000\u0000"), "a.exe"), null);
});

test("batch validation enforces file count, per-file and aggregate bytes", () => {
  const valid = [{size: 512, detectedMime: "application/pdf"}, {size: 512, detectedMime: "image/png"}];
  assert.equal(validateBatch(valid, limits).ok, true);
  assert.equal(validateBatch([], limits).code, "EMPTY_BATCH");
  assert.equal(validateBatch(Array(6).fill(valid[0]), limits).code, "BATCH_FILE_LIMIT");
  assert.equal(validateBatch([{size: 2048, detectedMime: "application/pdf"}], limits).code, "FILE_SIZE_LIMIT");
  assert.equal(validateBatch(Array(5).fill({size: 900, detectedMime: "application/pdf"}), limits).code, "BATCH_SIZE_LIMIT");
  assert.equal(validateBatch([{size: 10, detectedMime: null}], limits).code, "FILE_TYPE_MISMATCH");
});

test("capacity limits are independent per user and global", () => {
  assert.equal(checkCapacity({userActive: 1, globalActive: 1, queued: 0}, limits).ok, true);
  assert.equal(checkCapacity({userActive: 2, globalActive: 2, queued: 0}, limits).code, "USER_CONCURRENCY_LIMIT");
  assert.equal(checkCapacity({userActive: 1, globalActive: 4, queued: 0}, limits).code, "GLOBAL_CAPACITY_FULL");
  assert.equal(checkCapacity({userActive: 1, globalActive: 1, queued: 10}, limits).code, "QUEUE_FULL");
});

test("job lifecycle blocks illegal transitions", () => {
  assert.equal(canTransition("queued", "processing"), true);
  assert.equal(canTransition("completed", "processing"), false);
  assert.equal(assertTransition("processing", "completed"), "completed");
  assert.throws(() => assertTransition("completed", "queued"));
  assert.equal(isTerminal("failed"), true);
  assert.equal(isTerminal("processing"), false);
});

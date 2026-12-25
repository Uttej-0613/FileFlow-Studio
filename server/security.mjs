import {createHash, randomBytes} from "node:crypto";

export function createOpaqueToken() {
  return randomBytes(32).toString("base64url");
}

export function createOpaqueId() {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token) {
  if (typeof token !== "string" || token.length < 32 || token.length > 256) {
    throw new TypeError("Invalid session token");
  }
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function safeFilename(input) {
  if (typeof input !== "string") return "upload";
  const base = input.normalize("NFKC").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, "");
  const cleaned = base.replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/^\.+/, "").slice(0, 120);
  return cleaned || "upload";
}

export function privateObjectKey(jobId, kind) {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(jobId)) throw new TypeError("Invalid job identifier");
  if (!["input", "result"].includes(kind)) throw new TypeError("Invalid object kind");
  return `temporary/${jobId}/${kind}`;
}

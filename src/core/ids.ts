import crypto from "crypto";

export function newId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

export function newGuid(): string {
  return crypto.randomUUID();
}

export function randomHex(bytes: number): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function sha1(content: string | Buffer): string {
  return crypto.createHash("sha1").update(content).digest("hex");
}

export function sha256(content: string | Buffer): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

export function nowIso(): string {
  return new Date().toISOString();
}

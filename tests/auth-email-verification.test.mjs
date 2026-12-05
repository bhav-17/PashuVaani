import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { randomUUID } from "node:crypto";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-email-verification-"));
process.env.NODE_ENV = "production";
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "verification.sqlite");

const { getDb } = await import("../src/lib/db.ts");
const { createEmailVerificationToken, consumeEmailVerificationToken, EMAIL_VERIFICATION_TOKEN_TTL_MS } =
  await import("../src/lib/auth/email-verification.ts");
const db = getDb();
const userId = randomUUID();
db.prepare("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)").run(
  userId, "Test Farmer", "verify@example.com", "scrypt$test"
);

test("creates a high-entropy verification token with a 24-hour expiry", () => {
  const now = Date.UTC(2026, 0, 1);
  const result = createEmailVerificationToken(userId, now);
  assert.ok(result.token.length >= 40);
  assert.equal(Date.parse(result.expiresAt), now + EMAIL_VERIFICATION_TOKEN_TTL_MS);

  const row = db.prepare("SELECT token_hash FROM email_verification_tokens WHERE user_id = ?").get(userId);
  assert.ok(row.token_hash);
  assert.notEqual(row.token_hash, result.token);
});

test("consumes a valid token once and marks the account verified", () => {
  const result = createEmailVerificationToken(userId);
  assert.equal(consumeEmailVerificationToken(result.token), true);
  assert.equal(consumeEmailVerificationToken(result.token), false);

  const user = db.prepare("SELECT email_verified FROM users WHERE id = ?").get(userId);
  assert.equal(user.email_verified, 1);
});

test("rejects expired, unknown, and oversized tokens", () => {
  const now = Date.UTC(2026, 0, 1);
  const expired = createEmailVerificationToken(userId, now);
  assert.equal(consumeEmailVerificationToken(expired.token, now + EMAIL_VERIFICATION_TOKEN_TTL_MS), false);
  assert.equal(consumeEmailVerificationToken("not-a-real-token"), false);
  assert.equal(consumeEmailVerificationToken("x".repeat(257)), false);
});

test("replacing a verification token invalidates the previous active token", () => {
  const first = createEmailVerificationToken(userId);
  const second = createEmailVerificationToken(userId);
  assert.equal(consumeEmailVerificationToken(first.token), false);
  assert.equal(consumeEmailVerificationToken(second.token), true);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

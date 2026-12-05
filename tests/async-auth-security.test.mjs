import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-auth-security-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "auth-security.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const {
  clearAuthRateLimitAsync,
  consumeAuthRateLimitAsync,
} = await import("../src/lib/auth/rate-limit.ts");
const {
  consumeEmailVerificationTokenAsync,
  createEmailVerificationTokenAsync,
} = await import("../src/lib/auth/email-verification.ts");
const {
  consumePasswordResetTokenAsync,
  createPasswordResetTokenAsync,
} = await import("../src/lib/auth/password-reset.ts");
const db = getDb();
const userId = randomUUID();
db.prepare("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)")
  .run(userId, "Asha", "security@example.test", "scrypt$old");

test("rate limits atomically count, block, expire, and clear attempts", async () => {
  const key = "login:127.0.0.1:security@example.test";
  assert.equal((await consumeAuthRateLimitAsync(key, 3, 1000, 10_000)).allowed, true);
  assert.equal((await consumeAuthRateLimitAsync(key, 3, 1000, 10_100)).allowed, true);
  const blocked = await consumeAuthRateLimitAsync(key, 3, 1000, 10_200);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 1);
  assert.equal((await consumeAuthRateLimitAsync(key, 3, 1000, 10_300)).allowed, false);
  assert.equal((await consumeAuthRateLimitAsync(key, 3, 1000, 11_201)).allowed, true);
  await clearAuthRateLimitAsync(key);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM auth_rate_limits").get().count, 0);
});

test("email verification tokens are hashed, expiring, and single-use", async () => {
  const now = Date.parse("2026-12-05T10:00:00.000Z");
  const token = await createEmailVerificationTokenAsync(userId, now);
  const stored = db.prepare("SELECT token_hash, expires_at FROM email_verification_tokens WHERE user_id = ?")
    .get(userId);
  assert.equal(stored.token_hash, createHash("sha256").update(token.token).digest("hex"));
  assert.notEqual(stored.token_hash, token.token);
  assert.equal(await consumeEmailVerificationTokenAsync(token.token, now + 1000), true);
  assert.equal(db.prepare("SELECT email_verified FROM users WHERE id = ?").get(userId).email_verified, 1);
  assert.equal(await consumeEmailVerificationTokenAsync(token.token, now + 2000), false);
});

test("password reset changes the password and revokes all sessions", async () => {
  const sessionId = randomUUID();
  db.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)")
    .run(sessionId, userId, "session-hash", "2027-01-01T00:00:00.000Z");
  const now = Date.parse("2026-12-05T10:00:00.000Z");
  const token = await createPasswordResetTokenAsync(userId, now);
  assert.equal(await consumePasswordResetTokenAsync(token.token, "scrypt$new", now + 1000), true);
  assert.equal(db.prepare("SELECT password_hash FROM users WHERE id = ?").get(userId).password_hash, "scrypt$new");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM user_sessions WHERE user_id = ?").get(userId).count, 0);
  assert.equal(await consumePasswordResetTokenAsync(token.token, "scrypt$again", now + 2000), false);
});

test("expired verification and password reset tokens cannot be consumed", async () => {
  const now = Date.parse("2026-12-05T10:00:00.000Z");
  const verification = await createEmailVerificationTokenAsync(userId, now - 25 * 60 * 60 * 1000);
  const reset = await createPasswordResetTokenAsync(userId, now - 2 * 60 * 60 * 1000);
  assert.equal(await consumeEmailVerificationTokenAsync(verification.token, now), false);
  assert.equal(await consumePasswordResetTokenAsync(reset.token, "scrypt$expired", now), false);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

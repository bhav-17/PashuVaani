import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { randomUUID } from "node:crypto";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-password-reset-"));
process.env.NODE_ENV = "production";
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "password-reset.sqlite");

const { getDb } = await import("../src/lib/db.ts");
const { createPasswordResetToken, consumePasswordResetToken, PASSWORD_RESET_TOKEN_TTL_MS } =
  await import("../src/lib/auth/password-reset.ts");
const db = getDb();
const userId = randomUUID();
db.prepare("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)").run(
  userId, "Reset Farmer", "reset@example.com", "scrypt$old"
);

test("creates a random password reset token with a one-hour expiry", () => {
  const now = Date.UTC(2026, 0, 1);
  const result = createPasswordResetToken(userId, now);
  assert.ok(result.token.length >= 40);
  assert.equal(Date.parse(result.expiresAt), now + PASSWORD_RESET_TOKEN_TTL_MS);

  const row = db.prepare("SELECT token_hash FROM password_reset_tokens WHERE user_id = ?").get(userId);
  assert.ok(row.token_hash);
  assert.notEqual(row.token_hash, result.token);
});

test("consuming a valid reset changes the password and revokes all sessions", () => {
  db.prepare(
    "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)"
  ).run(randomUUID(), userId, "session-hash", new Date(Date.now() + 60_000).toISOString());

  const result = createPasswordResetToken(userId);
  assert.equal(consumePasswordResetToken(result.token, "scrypt$new"), true);
  assert.equal(consumePasswordResetToken(result.token, "scrypt$replay"), false);

  const user = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(userId);
  assert.equal(user.password_hash, "scrypt$new");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM user_sessions WHERE user_id = ?").get(userId).count, 0);
});

test("rejects expired, unknown, and oversized reset tokens", () => {
  const now = Date.UTC(2026, 0, 1);
  const expired = createPasswordResetToken(userId, now);
  assert.equal(consumePasswordResetToken(expired.token, "scrypt$bad", now + PASSWORD_RESET_TOKEN_TTL_MS), false);
  assert.equal(consumePasswordResetToken("not-a-real-token", "scrypt$bad"), false);
  assert.equal(consumePasswordResetToken("x".repeat(257), "scrypt$bad"), false);
});

test("a newer reset token invalidates the previous active token", () => {
  const first = createPasswordResetToken(userId);
  const second = createPasswordResetToken(userId);
  assert.equal(consumePasswordResetToken(first.token, "scrypt$old"), false);
  assert.equal(consumePasswordResetToken(second.token, "scrypt$latest"), true);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

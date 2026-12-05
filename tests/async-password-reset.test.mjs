import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createSqliteDatabase } from "../src/lib/db/async-database.ts";
import {
  createPasswordResetTokenAsync,
  consumePasswordResetTokenAsync,
  PASSWORD_RESET_TOKEN_TTL_MS,
} from "../src/lib/auth/async-password-reset.ts";

function setup() {
  const connection = new DatabaseSync(":memory:");
  connection.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      password_hash TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL
    );
    INSERT INTO users (id, password_hash) VALUES ('user-1', 'old-hash');
    INSERT INTO user_sessions (id, user_id) VALUES ('session-1', 'user-1'), ('session-2', 'user-1');
  `);
  return { connection, database: createSqliteDatabase(connection) };
}

test("issues hashed reset tokens with a one-hour expiry and replaces unused tokens", async () => {
  const { connection, database } = setup();
  try {
    const first = await createPasswordResetTokenAsync("user-1", 1_000, database);
    const second = await createPasswordResetTokenAsync("user-1", 2_000, database);
    assert.equal(first.expiresAt, new Date(1_000 + PASSWORD_RESET_TOKEN_TTL_MS).toISOString());
    assert.notEqual(first.token, second.token);
    const rows = await database.queryAll("SELECT token_hash, consumed_at FROM password_reset_tokens");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].token_hash === first.token, false);
    assert.equal(rows[0].token_hash === second.token, false);
    assert.equal(rows[0].consumed_at, null);
  } finally {
    connection.close();
  }
});

test("consumes a valid reset token once, changes the password, and revokes sessions", async () => {
  const { connection, database } = setup();
  try {
    const issued = await createPasswordResetTokenAsync("user-1", 10_000, database);
    assert.equal(await consumePasswordResetTokenAsync(issued.token, "new-hash", 20_000, database), true);
    assert.equal((await database.queryOne("SELECT password_hash FROM users WHERE id = 'user-1'")).password_hash, "new-hash");
    assert.equal((await database.queryOne("SELECT COUNT(*) AS count FROM user_sessions WHERE user_id = 'user-1'")).count, 0);
    assert.equal(await consumePasswordResetTokenAsync(issued.token, "third-hash", 20_001, database), false);
  } finally {
    connection.close();
  }
});

test("rejects expired, unknown, oversized, and empty-password reset attempts", async () => {
  const { connection, database } = setup();
  try {
    const issued = await createPasswordResetTokenAsync("user-1", 1_000, database);
    assert.equal(await consumePasswordResetTokenAsync(issued.token, "new-hash", 1_000 + PASSWORD_RESET_TOKEN_TTL_MS, database), false);
    assert.equal(await consumePasswordResetTokenAsync("unknown", "new-hash", 2_000, database), false);
    assert.equal(await consumePasswordResetTokenAsync("x".repeat(257), "new-hash", 2_000, database), false);
    assert.equal(await consumePasswordResetTokenAsync(issued.token, "", 2_000, database), false);
    assert.equal((await database.queryOne("SELECT password_hash FROM users WHERE id = 'user-1'")).password_hash, "old-hash");
  } finally {
    connection.close();
  }
});

test("rejects a token after user deletion cascades its token record", async () => {
  const { connection, database } = setup();
  try {
    const issued = await createPasswordResetTokenAsync("user-1", 1_000, database);
    await database.execute("DELETE FROM users WHERE id = 'user-1'");
    assert.equal(await consumePasswordResetTokenAsync(issued.token, "new-hash", 2_000, database), false);
    assert.equal((await database.queryOne("SELECT COUNT(*) AS count FROM password_reset_tokens")).count, 0);
  } finally {
    connection.close();
  }
});

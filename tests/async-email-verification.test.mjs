import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createSqliteDatabase } from "../src/lib/db/async-database.ts";
import {
  createEmailVerificationTokenAsync,
  consumeEmailVerificationTokenAsync,
  EMAIL_VERIFICATION_TOKEN_TTL_MS,
} from "../src/lib/auth/async-email-verification.ts";

function setup() {
  const connection = new DatabaseSync(":memory:");
  connection.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email_verified INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE email_verification_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    INSERT INTO users (id, email_verified) VALUES ('user-1', 0);
  `);
  return { connection, database: createSqliteDatabase(connection) };
}

test("issues only hashed, expiring verification tokens and invalidates older unused tokens", async () => {
  const { connection, database } = setup();
  try {
    const first = await createEmailVerificationTokenAsync("user-1", 1_000, database);
    const second = await createEmailVerificationTokenAsync("user-1", 2_000, database);
    assert.equal(first.expiresAt, new Date(1_000 + EMAIL_VERIFICATION_TOKEN_TTL_MS).toISOString());
    assert.notEqual(first.token, second.token);
    const rows = await database.queryAll("SELECT token_hash, consumed_at FROM email_verification_tokens");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].token_hash === first.token, false);
    assert.equal(rows[0].token_hash === second.token, false);
    assert.equal(rows[0].consumed_at, null);
  } finally {
    connection.close();
  }
});

test("consumes a valid verification token once and activates the account", async () => {
  const { connection, database } = setup();
  try {
    const issued = await createEmailVerificationTokenAsync("user-1", 10_000, database);
    assert.equal(await consumeEmailVerificationTokenAsync(issued.token, 20_000, database), true);
    assert.equal((await database.queryOne("SELECT email_verified FROM users WHERE id = 'user-1'")).email_verified, 1);
    assert.equal(await consumeEmailVerificationTokenAsync(issued.token, 20_001, database), false);
  } finally {
    connection.close();
  }
});

test("rejects expired, unknown, and oversized tokens without changing the user", async () => {
  const { connection, database } = setup();
  try {
    const issued = await createEmailVerificationTokenAsync("user-1", 1_000, database);
    assert.equal(await consumeEmailVerificationTokenAsync(issued.token, 1_000 + EMAIL_VERIFICATION_TOKEN_TTL_MS, database), false);
    assert.equal(await consumeEmailVerificationTokenAsync("unknown", 2_000, database), false);
    assert.equal(await consumeEmailVerificationTokenAsync("x".repeat(257), 2_000, database), false);
    assert.equal((await database.queryOne("SELECT email_verified FROM users WHERE id = 'user-1'")).email_verified, 0);
  } finally {
    connection.close();
  }
});

test("rejects a token after account deletion cascades its token record", async () => {
  const { connection, database } = setup();
  try {
    const issued = await createEmailVerificationTokenAsync("user-1", 1_000, database);
    await database.execute("DELETE FROM users WHERE id = 'user-1'");
    assert.equal(await consumeEmailVerificationTokenAsync(issued.token, 2_000, database), false);
    assert.equal((await database.queryOne("SELECT COUNT(*) AS count FROM email_verification_tokens")).count, 0);
  } finally {
    connection.close();
  }
});

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createSqliteDatabase } from "../src/lib/db/async-database.ts";
import {
  clearAuthRateLimitAsync,
  consumeAuthRateLimitAsync,
} from "../src/lib/auth/async-rate-limit.ts";

function setup() {
  const connection = new DatabaseSync(":memory:");
  connection.exec(`
    CREATE TABLE auth_rate_limits (
      key_hash TEXT PRIMARY KEY,
      window_started_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      blocked_until INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  return { connection, database: createSqliteDatabase(connection) };
}

test("allows attempts up to the configured threshold and then blocks", async () => {
  const { connection, database } = setup();
  try {
    assert.deepEqual(await consumeAuthRateLimitAsync("login:ip", 3, 10_000, database, 1_000), {
      allowed: true, retryAfterSeconds: 0,
    });
    assert.equal((await consumeAuthRateLimitAsync("login:ip", 3, 10_000, database, 2_000)).allowed, true);
    const blocked = await consumeAuthRateLimitAsync("login:ip", 3, 10_000, database, 3_000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterSeconds, 10);
    const stillBlocked = await consumeAuthRateLimitAsync("login:ip", 3, 10_000, database, 4_000);
    assert.equal(stillBlocked.allowed, false);
    assert.equal(stillBlocked.retryAfterSeconds, 9);
  } finally {
    connection.close();
  }
});

test("resets an expired window and supports clearing an individual key", async () => {
  const { connection, database } = setup();
  try {
    await consumeAuthRateLimitAsync("register:ip", 1, 1_000, database, 1_000);
    assert.equal((await consumeAuthRateLimitAsync("register:ip", 1, 1_000, database, 1_500)).allowed, false);
    assert.equal((await consumeAuthRateLimitAsync("register:ip", 1, 1_000, database, 2_001)).allowed, true);
    await clearAuthRateLimitAsync("register:ip", database);
    assert.equal((await database.queryOne("SELECT COUNT(*) AS count FROM auth_rate_limits")).count, 0);
  } finally {
    connection.close();
  }
});

test("stores only a hash of the caller-provided key", async () => {
  const { connection, database } = setup();
  try {
    await consumeAuthRateLimitAsync("login:192.0.2.1:farmer@example.test", 4, 60_000, database, 1_000);
    const row = await database.queryOne("SELECT key_hash FROM auth_rate_limits");
    assert.equal(row.key_hash.length, 64);
    assert.notEqual(row.key_hash, "login:192.0.2.1:farmer@example.test");
  } finally {
    connection.close();
  }
});

test("rejects invalid rate-limit configuration", async () => {
  const { connection, database } = setup();
  try {
    await assert.rejects(() => consumeAuthRateLimitAsync("key", 0, 1_000, database), /must be valid/);
    await assert.rejects(() => consumeAuthRateLimitAsync("key", 1, 0, database), /must be valid/);
  } finally {
    connection.close();
  }
});

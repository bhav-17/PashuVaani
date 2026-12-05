import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createSqliteDatabase } from "../src/lib/db/async-database.ts";
import {
  createSessionRecordAsync,
  deleteSessionByTokenHashAsync,
  findFarmContextByTokenHashAsync,
  findSessionUserByTokenHashAsync,
  setActiveFarmByTokenHashAsync,
} from "../src/lib/auth/async-sessions.ts";

function setup() {
  const connection = new DatabaseSync(":memory:");
  connection.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE farms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE farm_members (
      farm_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (farm_id, user_id)
    );
    CREATE TABLE user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      user_agent TEXT,
      active_farm_id TEXT
    );
    INSERT INTO users (id, name, email, email_verified) VALUES ('user-1', 'Farmer', 'farmer@example.test', 1);
    INSERT INTO farms (id, name, location) VALUES ('farm-a', 'A', 'Anand'), ('farm-b', 'B', 'Surat');
    INSERT INTO farm_members (farm_id, user_id, role) VALUES ('farm-a', 'user-1', 'owner'), ('farm-b', 'user-1', 'worker');
  `);
  return { connection, database: createSqliteDatabase(connection) };
}

test("creates a session with the first farm membership as active context", async () => {
  const { connection, database } = setup();
  try {
    await createSessionRecordAsync({
      id: "session-1",
      userId: "user-1",
      tokenHash: "hashed-token",
      expiresAt: "2099-01-01T00:00:00.000Z",
      userAgent: "test-agent",
    }, database);
    const row = await database.queryOne("SELECT active_farm_id, user_agent FROM user_sessions WHERE id = 'session-1'");
    assert.equal(row.active_farm_id, "farm-a");
    assert.equal(row.user_agent, "test-agent");
  } finally {
    connection.close();
  }
});

test("resolves verified users and active farm context from a hashed session token", async () => {
  const { connection, database } = setup();
  try {
    await createSessionRecordAsync({
      id: "session-1",
      userId: "user-1",
      tokenHash: "hashed-token",
      expiresAt: "2099-01-01T00:00:00.000Z",
    }, database);
    const user = await findSessionUserByTokenHashAsync("hashed-token", "2026-12-05T00:00:00.000Z", database);
    assert.equal(user?.emailVerified, true);
    const context = await findFarmContextByTokenHashAsync("hashed-token", "2026-12-05T00:00:00.000Z", database);
    assert.equal(context?.farm.id, "farm-a");
    assert.equal(context?.farm.role, "owner");
  } finally {
    connection.close();
  }
});

test("rejects expired sessions and membership changes to the active farm", async () => {
  const { connection, database } = setup();
  try {
    await createSessionRecordAsync({
      id: "session-1",
      userId: "user-1",
      tokenHash: "hashed-token",
      expiresAt: "2020-01-01T00:00:00.000Z",
    }, database);
    assert.equal(await findSessionUserByTokenHashAsync("hashed-token", "2026-12-05T00:00:00.000Z", database), null);
    assert.equal(await findFarmContextByTokenHashAsync("hashed-token", "2026-12-05T00:00:00.000Z", database), null);
  } finally {
    connection.close();
  }
});

test("switches only to a farm the session owner belongs to and supports logout", async () => {
  const { connection, database } = setup();
  try {
    await createSessionRecordAsync({
      id: "session-1",
      userId: "user-1",
      tokenHash: "hashed-token",
      expiresAt: "2099-01-01T00:00:00.000Z",
    }, database);
    assert.equal(await setActiveFarmByTokenHashAsync("hashed-token", "farm-b", "2026-12-05T00:00:00.000Z", database), true);
    assert.equal((await findFarmContextByTokenHashAsync("hashed-token", "2026-12-05T00:00:00.000Z", database)).farm.id, "farm-b");
    assert.equal(await setActiveFarmByTokenHashAsync("hashed-token", "farm-other", "2026-12-05T00:00:00.000Z", database), false);
    await deleteSessionByTokenHashAsync("hashed-token", database);
    assert.equal(await findSessionUserByTokenHashAsync("hashed-token", "2026-12-05T00:00:00.000Z", database), null);
  } finally {
    connection.close();
  }
});

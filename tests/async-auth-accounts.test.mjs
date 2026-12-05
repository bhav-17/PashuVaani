import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createSqliteDatabase } from "../src/lib/db/async-database.ts";
import {
  createAccountAsync,
  findUserForLoginAsync,
  listUserFarmsAsync,
} from "../src/lib/auth/async-accounts.ts";

function setup() {
  const connection = new DatabaseSync(":memory:");
  connection.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT,
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE farms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE farm_profiles (
      farm_id TEXT PRIMARY KEY,
      farmer_name TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE farm_members (
      farm_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (farm_id, user_id)
    );
    INSERT INTO farms (id, name, location) VALUES ('legacy-farm', 'Old Farm', 'Old Village');
    INSERT INTO farm_profiles (farm_id, farmer_name) VALUES ('legacy-farm', 'Old Farmer');
  `);
  return { connection, database: createSqliteDatabase(connection) };
}

const input = (overrides = {}) => ({
  name: "Bhavya",
  email: "farmer@example.test",
  passwordHash: "scrypt$test-hash",
  farmName: "Green Dairy",
  location: "Anand",
  ...overrides,
});

test("first registered farmer claims the legacy farm without losing its identity", async () => {
  const { connection, database } = setup();
  try {
    const account = await createAccountAsync(input(), database);
    assert.ok(account);
    assert.equal(account.farm.id, "legacy-farm");
    assert.equal(account.farm.name, "Green Dairy");
    assert.equal((await database.queryOne("SELECT farmer_name FROM farm_profiles WHERE farm_id = ?", ["legacy-farm"])).farmer_name, "Bhavya");
    assert.equal((await database.queryOne("SELECT role FROM farm_members WHERE user_id = ?", [account.user.id])).role, "owner");
  } finally {
    connection.close();
  }
});

test("subsequent farmers receive isolated farms and duplicate emails are rejected", async () => {
  const { connection, database } = setup();
  try {
    const first = await createAccountAsync(input(), database);
    const second = await createAccountAsync(input({
      name: "Asha",
      email: "asha@example.test",
      farmName: "Asha Dairy",
    }), database);
    assert.ok(first && second);
    assert.notEqual(first.farm.id, second.farm.id);
    assert.equal(await createAccountAsync(input({ email: "FARMER@example.test" }), database), null);
    assert.equal((await listUserFarmsAsync(first.user.id, database)).length, 1);
    assert.equal((await listUserFarmsAsync(second.user.id, database)).length, 1);
  } finally {
    connection.close();
  }
});

test("finds login records case-insensitively without exposing password hashes in farm lists", async () => {
  const { connection, database } = setup();
  try {
    const account = await createAccountAsync(input(), database);
    assert.ok(account);
    const user = await findUserForLoginAsync("FARMER@EXAMPLE.TEST", database);
    assert.equal(user?.id, account.user.id);
    assert.equal(user?.passwordHash, "scrypt$test-hash");
    const farms = await listUserFarmsAsync(account.user.id, database);
    assert.deepEqual(Object.keys(farms[0]).sort(), ["id", "location", "name", "role"]);
  } finally {
    connection.close();
  }
});

test("rolls back account creation if the legacy profile is missing", async () => {
  const { connection, database } = setup();
  try {
    await database.execute("DELETE FROM farm_profiles WHERE farm_id = ?", ["legacy-farm"]);
    await assert.rejects(() => createAccountAsync(input(), database), /profile is missing/);
    assert.equal((await database.queryOne("SELECT COUNT(*) AS count FROM users")).count, 0);
    assert.equal((await database.queryOne("SELECT COUNT(*) AS count FROM farm_members")).count, 0);
  } finally {
    connection.close();
  }
});

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createSqliteDatabase } from "../src/lib/db/async-database.ts";

test("provides async queryOne, queryAll, and execute over SQLite", async () => {
  const connection = new DatabaseSync(":memory:");
  const db = createSqliteDatabase(connection);
  await db.execute("CREATE TABLE animals (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
  const inserted = await db.execute("INSERT INTO animals (name) VALUES (?)", ["Gauri"]);
  assert.equal(inserted.rowsAffected, 1);
  assert.equal(inserted.lastInsertRowid, 1);
  assert.deepEqual(await db.queryOne("SELECT name FROM animals WHERE id = ?", [1]), { name: "Gauri" });
  assert.deepEqual(await db.queryAll("SELECT name FROM animals ORDER BY id"), [{ name: "Gauri" }]);
  connection.close();
});

test("rolls back async SQLite transactions on errors", async () => {
  const connection = new DatabaseSync(":memory:");
  const db = createSqliteDatabase(connection);
  await db.execute("CREATE TABLE records (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
  await assert.rejects(() => db.transaction(async (tx) => {
    await tx.execute("INSERT INTO records (name) VALUES (?)", ["temporary"]);
    throw new Error("abort");
  }), /abort/);
  assert.equal(await db.queryOne("SELECT id FROM records"), undefined);
  connection.close();
});

test("commits async SQLite transactions and serializes transaction operations", async () => {
  const connection = new DatabaseSync(":memory:");
  const db = createSqliteDatabase(connection);
  await db.execute("CREATE TABLE records (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
  await db.transaction(async (tx) => {
    await tx.execute("INSERT INTO records (name) VALUES (?)", ["one"]);
    await tx.execute("INSERT INTO records (name) VALUES (?)", ["two"]);
  });
  const rows = await db.queryAll("SELECT name FROM records ORDER BY id");
  assert.deepEqual(rows, [{ name: "one" }, { name: "two" }]);
  connection.close();
});

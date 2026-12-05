import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createSqliteDatabase } from "../src/lib/db/async-database.ts";
import { getDatabaseHealth } from "../src/lib/db/health.ts";

test("reports SQLite health and the current animal count", async () => {
  const connection = new DatabaseSync(":memory:");
  connection.exec("CREATE TABLE animals (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
  connection.exec("INSERT INTO animals (name) VALUES ('Gauri'), ('Moti')");
  const health = await getDatabaseHealth(createSqliteDatabase(connection), "sqlite");
  assert.deepEqual(health, {
    status: "ok",
    database: "sqlite",
    animalsCount: 2,
  });
  connection.close();
});

test("reports Turso as the provider when the injected adapter is remote", async () => {
  const database = {
    queryOne: async () => ({ count: 17 }),
  };
  assert.deepEqual(await getDatabaseHealth(database, "turso"), {
    status: "ok",
    database: "turso",
    animalsCount: 17,
  });
});

test("fails closed for invalid database count values", async () => {
  await assert.rejects(
    () => getDatabaseHealth({ queryOne: async () => ({ count: Number.MAX_SAFE_INTEGER + 1 }) }, "turso"),
    /invalid animals count/
  );
});

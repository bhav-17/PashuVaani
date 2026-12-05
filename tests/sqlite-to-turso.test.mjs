import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createSqliteDatabase } from "../src/lib/db/async-database.ts";
import { INITIAL_TURSO_SCHEMA } from "../src/lib/db/migrations/0001_initial_schema.ts";
import { importSqliteToTurso } from "../src/lib/db/sqlite-to-turso.ts";

function createSchema() {
  const db = new DatabaseSync(":memory:");
  for (const statement of INITIAL_TURSO_SCHEMA.statements) db.exec(statement);
  return db;
}

test("imports legacy farm data and verifies the result with an idempotent ledger", async () => {
  const source = createSchema();
  const target = createSchema();
  source.prepare("INSERT INTO farms (id, name, location) VALUES ('farm-a', 'A', 'Anand')").run();
  source.prepare("INSERT INTO users (id, name, email, password_hash, email_verified) VALUES ('user-a', 'Asha', 'asha@example.test', 'scrypt$hash', 1)").run();
  source.prepare("INSERT INTO farm_members (farm_id, user_id, role) VALUES ('farm-a', 'user-a', 'owner')").run();
  source.prepare("INSERT INTO farm_profiles (farm_id, farmer_name) VALUES ('farm-a', 'Asha')").run();
  const animalId = source.prepare(
    "INSERT INTO animals (farm_id, name, tag_number, species) VALUES ('farm-a', 'Gauri', 'COW-001', 'Cow')"
  ).run().lastInsertRowid;
  source.prepare(
    "INSERT INTO milk_records (farm_id, animal_id, record_date, quantity_litres) VALUES ('farm-a', ?, '2026-12-05', 8)"
  ).run(animalId);
  source.prepare(
    "INSERT INTO health_records (farm_id, animal_id, record_date, category, title, description) VALUES ('farm-a', ?, '2026-12-05', 'Vaccination', 'FMD', 'Done')"
  ).run(animalId);

  const adapter = createSqliteDatabase(target);
  const first = await importSqliteToTurso(source, adapter);
  assert.ok(first.imported.some((item) => item.table === "animals" && item.rows === 1));
  assert.ok(first.imported.some((item) => item.table === "milk_records" && item.rows === 1));
  assert.equal(target.prepare("SELECT COUNT(*) AS count FROM animals").get().count, 1);
  assert.equal(target.prepare("SELECT COUNT(*) AS count FROM health_records").get().count, 1);

  const second = await importSqliteToTurso(source, adapter);
  assert.equal(second.imported.length, 0);
  assert.equal(second.skipped.length, 15);
  source.close();
  target.close();
});

test("refuses to import into a non-empty target without a matching ledger", async () => {
  const source = createSchema();
  const target = createSchema();
  source.prepare("INSERT INTO farms (id, name) VALUES ('farm-a', 'A')").run();
  target.prepare("INSERT INTO farms (id, name) VALUES ('already-there', 'Existing')").run();
  const adapter = createSqliteDatabase(target);
  await assert.rejects(() => importSqliteToTurso(source, adapter), /Target table 'farms' is not empty/);
  source.close();
  target.close();
});

test("refuses to import source records without farm ownership columns", async () => {
  const source = new DatabaseSync(":memory:");
  source.exec("CREATE TABLE farms (id TEXT PRIMARY KEY)");
  source.exec("CREATE TABLE users (id TEXT PRIMARY KEY)");
  source.exec("CREATE TABLE farm_members (farm_id TEXT, user_id TEXT)");
  source.exec("CREATE TABLE animals (id INTEGER PRIMARY KEY, name TEXT)");
  const target = createSchema();
  await assert.rejects(
    () => importSqliteToTurso(source, createSqliteDatabase(target)),
    /has no farm_id/
  );
  source.close();
  target.close();
});

test("detects source changes after a completed table import", async () => {
  const source = createSchema();
  const target = createSchema();
  source.prepare("INSERT INTO farms (id, name) VALUES ('farm-a', 'A')").run();
  source.prepare("INSERT INTO users (id, name, email) VALUES ('user-a', 'Asha', 'asha@example.test')").run();
  source.prepare("INSERT INTO farm_members (farm_id, user_id) VALUES ('farm-a', 'user-a')").run();
  const adapter = createSqliteDatabase(target);
  await importSqliteToTurso(source, adapter);
  source.prepare("UPDATE farms SET name = 'Changed' WHERE id = 'farm-a'").run();
  await assert.rejects(() => importSqliteToTurso(source, adapter), /changed after import/);
  source.close();
  target.close();
});

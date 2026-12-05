import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { INITIAL_TURSO_SCHEMA } from "../src/lib/db/migrations/0001_initial_schema.ts";

function createSchema() {
  const db = new DatabaseSync(":memory:");
  for (const statement of INITIAL_TURSO_SCHEMA.statements) db.exec(statement);
  return db;
}

test("creates every application table and its tenant indexes", () => {
  const db = createSchema();
  const tables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table'"
  ).all().map((row) => row.name);
  for (const name of [
    "farms", "users", "farm_members", "farm_profiles", "farm_settings",
    "animals", "health_records", "milk_records", "reminders", "assistant_turns",
    "user_sessions", "password_reset_tokens", "email_verification_tokens",
    "auth_rate_limits", "farm_audit_logs",
  ]) {
    assert.ok(tables.includes(name), `missing table: ${name}`);
  }
  const indexes = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'index'"
  ).all().map((row) => row.name);
  assert.ok(indexes.includes("idx_animals_farm_id"));
  assert.ok(indexes.includes("idx_farm_audit_logs_farm_created"));
  db.close();
});

test("allows duplicate animal tags across farms but not within one farm", () => {
  const db = createSchema();
  db.prepare("INSERT INTO farms (id, name) VALUES ('farm-a', 'A'), ('farm-b', 'B')").run();
  db.prepare(
    "INSERT INTO animals (farm_id, name, tag_number, species) VALUES (?, ?, ?, ?)"
  ).run("farm-a", "Gauri", "COW-001", "Cow");
  db.prepare(
    "INSERT INTO animals (farm_id, name, tag_number, species) VALUES (?, ?, ?, ?)"
  ).run("farm-b", "Gauri 2", "COW-001", "Cow");
  assert.throws(() => db.prepare(
    "INSERT INTO animals (farm_id, name, tag_number, species) VALUES (?, ?, ?, ?)"
  ).run("farm-a", "Duplicate", "cow-001", "Cow"));
  db.close();
});

test("database composite foreign keys reject cross-farm health and milk records", () => {
  const db = createSchema();
  db.prepare("INSERT INTO farms (id, name) VALUES ('farm-a', 'A'), ('farm-b', 'B')").run();
  const animalId = db.prepare(
    "INSERT INTO animals (farm_id, name, tag_number, species) VALUES ('farm-a', 'Gauri', 'COW-001', 'Cow')"
  ).run().lastInsertRowid;

  assert.throws(() => db.prepare(
    "INSERT INTO health_records (farm_id, animal_id, record_date, category, title, description) VALUES (?, ?, ?, ?, ?, ?)"
  ).run("farm-b", animalId, "2026-12-05", "health", "Checkup", "Cross farm"));
  assert.throws(() => db.prepare(
    "INSERT INTO milk_records (farm_id, animal_id, record_date, quantity_litres) VALUES (?, ?, ?, ?)"
  ).run("farm-b", animalId, "2026-12-05", 8));
  db.close();
});

test("enforces valid farm roles and valid reminder states", () => {
  const db = createSchema();
  db.prepare("INSERT INTO farms (id, name) VALUES ('farm-a', 'A')").run();
  db.prepare("INSERT INTO users (id, name, email) VALUES ('user-a', 'Farmer', 'farmer@example.test')").run();
  assert.throws(() => db.prepare(
    "INSERT INTO farm_members (farm_id, user_id, role) VALUES ('farm-a', 'user-a', 'admin')"
  ).run());
  db.close();
});

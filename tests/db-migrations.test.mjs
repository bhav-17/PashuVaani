import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-migration-"));
const databasePath = path.join(directory, "legacy.sqlite");

process.env.NODE_ENV = "production";
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";
process.env.PASHUVAANI_DB_PATH = databasePath;

// Build the smallest representative V1 database before loading the current
// initializer. The initializer must preserve this row and attach it to legacy-farm.
const legacyDb = new DatabaseSync(databasePath);
legacyDb.exec(`
  CREATE TABLE animals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    tag_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
    species TEXT NOT NULL,
    breed TEXT NOT NULL DEFAULT '',
    gender TEXT NOT NULL DEFAULT 'Female',
    date_of_birth TEXT,
    age_months INTEGER,
    weight_kg REAL,
    photo_url TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE farm_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    farm_name TEXT NOT NULL,
    farmer_name TEXT NOT NULL,
    village_location TEXT NOT NULL,
    default_language TEXT NOT NULL DEFAULT 'en',
    speech_enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  INSERT INTO farm_settings
    (id, farm_name, farmer_name, village_location, default_language, speech_enabled)
    VALUES (1, 'Legacy Dairy', 'Existing Farmer', 'Existing Village', 'hi', 1);

  INSERT INTO animals
    (id, name, tag_number, species, breed, gender)
    VALUES (7, 'Existing Cow', 'COW-007', 'Cow', 'Gir', 'Female');
`);
legacyDb.close();

const { getDb, LEGACY_FARM_ID } = await import("../src/lib/db.ts");
const db = getDb();

test("creates the tenant foundation tables", () => {
  const names = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).map((row) => row.name);
  assert.ok(names.includes("users"));
  assert.ok(names.includes("farms"));
  assert.ok(names.includes("farm_members"));
  assert.ok(names.includes("farm_profiles"));
  assert.ok(names.includes("user_sessions"));
  assert.ok(names.includes("password_reset_tokens"));
  assert.ok(names.includes("email_verification_tokens"));
  assert.ok(names.includes("farm_audit_logs"));
});

test("adds password storage to users without requiring an existing account", () => {
  const columns = db.prepare("PRAGMA table_info(users)").all().map((column) => column.name);
  assert.ok(columns.includes("password_hash"));
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM users").get()).count, 0);
});

test("creates expiring, single-use email verification token storage", () => {
  const columns = db.prepare("PRAGMA table_info(email_verification_tokens)").all().map((column) => column.name);
  assert.ok(columns.includes("user_id"));
  assert.ok(columns.includes("token_hash"));
  assert.ok(columns.includes("expires_at"));
  assert.ok(columns.includes("consumed_at"));

  const foreignKeys = db.prepare("PRAGMA foreign_key_list(email_verification_tokens)").all();
  assert.ok(foreignKeys.some((key) => key.table === "users" && key.from === "user_id"));
});

test("creates farm-scoped audit log storage with actor retention semantics", () => {
  const columns = db.prepare("PRAGMA table_info(farm_audit_logs)").all().map((column) => column.name);
  assert.ok(columns.includes("farm_id"));
  assert.ok(columns.includes("actor_user_id"));
  assert.ok(columns.includes("action"));
  assert.ok(columns.includes("entity_type"));
  assert.ok(columns.includes("metadata_json"));

  const foreignKeys = db.prepare("PRAGMA foreign_key_list(farm_audit_logs)").all();
  assert.ok(foreignKeys.some((key) => key.table === "farms" && key.from === "farm_id" && key.on_delete === "CASCADE"));
  assert.ok(foreignKeys.some((key) => key.table === "users" && key.from === "actor_user_id" && key.on_delete === "SET NULL"));
});

test("stores an active farm reference on each user session", () => {
  const columns = db.prepare("PRAGMA table_info(user_sessions)").all().map((column) => column.name);
  assert.ok(columns.includes("active_farm_id"));
});

test("backfills existing V1 animals into the stable legacy farm", () => {
  const animal = db.prepare("SELECT id, name, farm_id FROM animals WHERE id = 7").get();

  assert.equal(animal.id, 7);
  assert.equal(animal.name, "Existing Cow");
  assert.equal(animal.farm_id, LEGACY_FARM_ID);
});

test("copies legacy farm preferences without replacing the original settings", () => {
  const farm = db.prepare("SELECT name, location FROM farms WHERE id = ?").get(LEGACY_FARM_ID);
  const profile = db.prepare("SELECT farmer_name, default_language FROM farm_profiles WHERE farm_id = ?").get(LEGACY_FARM_ID);

  assert.equal(farm.name, "Legacy Dairy");
  assert.equal(farm.location, "Existing Village");
  assert.equal(profile.farmer_name, "Existing Farmer");
  assert.equal(profile.default_language, "hi");
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM animals").get()).count, 1);
});

test("does not seed fictional animals in production", () => {
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM animals WHERE tag_number = 'COW-001'").get()).count, 0);
});

test("leaves no broken foreign-key references after backfill", () => {
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

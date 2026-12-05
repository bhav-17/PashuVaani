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
  const names = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map((row) => row.name);
  assert.ok(names.includes("users"));
  assert.ok(names.includes("farms"));
  assert.ok(names.includes("farm_members"));
  assert.ok(names.includes("farm_profiles"));
});

test("backfills existing V1 animals into the stable legacy farm", () => {
  const animal = db.prepare("SELECT id, name, farm_id FROM animals WHERE id = 7").get() as
    | { id: number; name: string; farm_id: string }
    | undefined;

  assert.deepEqual(animal, {
    id: 7,
    name: "Existing Cow",
    farm_id: LEGACY_FARM_ID,
  });
});

test("copies legacy farm preferences without replacing the original settings", () => {
  const farm = db.prepare("SELECT name, location FROM farms WHERE id = ?").get(LEGACY_FARM_ID) as
    | { name: string; location: string }
    | undefined;
  const profile = db.prepare("SELECT farmer_name, default_language FROM farm_profiles WHERE farm_id = ?").get(LEGACY_FARM_ID) as
    | { farmer_name: string; default_language: string }
    | undefined;

  assert.deepEqual(farm, { name: "Legacy Dairy", location: "Existing Village" });
  assert.deepEqual(profile, { farmer_name: "Existing Farmer", default_language: "hi" });
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM animals").get() as { count: number }).count, 1);
});

test("does not seed fictional animals in production", () => {
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM animals WHERE tag_number = 'COW-001'").get() as { count: number }).count, 0);
});

test("leaves no broken foreign-key references after backfill", () => {
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

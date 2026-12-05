import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createSqliteDatabase } from "../src/lib/db/async-database.ts";
import {
  createAnimalAsync,
  deleteAnimalAsync,
  getAnimalByIdAsync,
  getAnimalByTagAsync,
  listAnimalsAsync,
  updateAnimalAsync,
} from "../src/lib/repositories/async-animal-repository.ts";

function setup() {
  const connection = new DatabaseSync(":memory:");
  connection.exec(`
    CREATE TABLE animals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      farm_id TEXT NOT NULL,
      name TEXT NOT NULL,
      tag_number TEXT NOT NULL,
      species TEXT NOT NULL,
      breed TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT 'Female',
      date_of_birth TEXT,
      age_months INTEGER,
      weight_kg REAL,
      photo_url TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (farm_id, tag_number)
    );
    CREATE TABLE milk_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      farm_id TEXT NOT NULL,
      animal_id INTEGER NOT NULL,
      record_date TEXT NOT NULL,
      quantity_litres REAL NOT NULL
    );
    CREATE TABLE reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      farm_id TEXT NOT NULL,
      animal_id INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE health_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      farm_id TEXT NOT NULL,
      animal_id INTEGER NOT NULL,
      record_date TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL
    );
  `);
  return { connection, database: createSqliteDatabase(connection) };
}

const animal = (overrides = {}) => ({
  name: "Gauri",
  tagNumber: "COW-001",
  species: "Cow",
  breed: "Gir",
  gender: "Female",
  dateOfBirth: null,
  ageMonths: 48,
  weightKg: 410,
  photoUrl: null,
  notes: null,
  ...overrides,
});

test("lists only the selected farm and calculates animal summaries in one query", async () => {
  const { connection, database } = setup();
  try {
    const first = await createAnimalAsync(animal(), "farm-a", database);
    await createAnimalAsync(animal({ name: "Other Gauri", tagNumber: "COW-001" }), "farm-b", database);
    await database.execute(
      "INSERT INTO milk_records (farm_id, animal_id, record_date, quantity_litres) VALUES (?, ?, ?, ?)",
      ["farm-a", first.id, "2026-12-05", 8]
    );
    await database.execute(
      "INSERT INTO milk_records (farm_id, animal_id, record_date, quantity_litres) VALUES (?, ?, ?, ?)",
      ["farm-b", 2, "2026-12-05", 90]
    );
    await database.execute(
      "INSERT INTO reminders (farm_id, animal_id, due_date, status) VALUES (?, ?, ?, ?)",
      ["farm-a", first.id, "2026-01-01", "pending"]
    );
    await database.execute(
      "INSERT INTO health_records (farm_id, animal_id, record_date, title, category) VALUES (?, ?, ?, ?, ?)",
      ["farm-a", first.id, "2026-12-01", "Routine check", "General Observation"]
    );

    const rows = await listAnimalsAsync({}, "farm-a", database);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, first.id);
    assert.equal(rows[0].latestMilkLitres, 8);
    assert.equal(rows[0].averageMilkLitres, 8);
    assert.equal(rows[0].pendingRemindersCount, 1);
    assert.equal(rows[0].overdueRemindersCount, 1);
    assert.equal(rows[0].recentHealthCount, 1);
    assert.equal(rows[0].latestHealthNote, "Routine check");
  } finally {
    connection.close();
  }
});

test("supports case-insensitive tag lookup and prevents cross-farm reads", async () => {
  const { connection, database } = setup();
  try {
    const created = await createAnimalAsync(animal(), "farm-a", database);
    assert.equal((await getAnimalByTagAsync("cow-001", "farm-a", database))?.id, created.id);
    assert.equal(await getAnimalByIdAsync(created.id, "farm-b", database), null);
    assert.equal(await getAnimalByTagAsync("COW-001", "farm-b", database), null);
  } finally {
    connection.close();
  }
});

test("updates and deletes only records belonging to the active farm", async () => {
  const { connection, database } = setup();
  try {
    const created = await createAnimalAsync(animal(), "farm-a", database);
    assert.equal(await updateAnimalAsync(created.id, { name: "Gauri 2" }, "farm-b", database), null);
    const updated = await updateAnimalAsync(created.id, { name: "Gauri 2" }, "farm-a", database);
    assert.equal(updated?.name, "Gauri 2");
    assert.equal(await deleteAnimalAsync(created.id, "farm-b", database), false);
    assert.equal(await deleteAnimalAsync(created.id, "farm-a", database), true);
  } finally {
    connection.close();
  }
});

test("rejects duplicate tags inside one farm while allowing the same tag in another farm", async () => {
  const { connection, database } = setup();
  try {
    await createAnimalAsync(animal(), "farm-a", database);
    await createAnimalAsync(animal(), "farm-b", database);
    await assert.rejects(() => createAnimalAsync(animal({ name: "Duplicate" }), "farm-a", database));
  } finally {
    connection.close();
  }
});

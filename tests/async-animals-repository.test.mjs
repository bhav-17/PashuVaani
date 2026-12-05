import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-animals-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "animals.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const {
  createAnimalAsync,
  deleteAnimalAsync,
  getAnimalByIdAsync,
  getAnimalByTagAsync,
  listAnimalsAsync,
  updateAnimalAsync,
} = await import("../src/lib/repositories/animals-repository.ts");
const db = getDb();
db.prepare("INSERT INTO farms (id, name) VALUES ('farm-one', 'One'), ('farm-two', 'Two')").run();

const input = {
  name: "Gauri",
  tagNumber: "COW-001",
  species: "Cow",
  breed: "Gir",
  gender: "Female",
  dateOfBirth: null,
  ageMonths: 48,
  weightKg: 410,
  photoUrl: null,
  notes: "Healthy dairy cow",
};

test("creates and reads animals only within the supplied farm", async () => {
  const animal = await createAnimalAsync(input, "farm-one");
  assert.equal(animal.name, "Gauri");
  assert.equal(animal.tagNumber, "COW-001");
  assert.equal((await getAnimalByIdAsync(animal.id, "farm-one"))?.id, animal.id);
  assert.equal(await getAnimalByIdAsync(animal.id, "farm-two"), null);
  assert.equal((await getAnimalByTagAsync("cow-001", "farm-one"))?.id, animal.id);
  assert.equal(await getAnimalByTagAsync("COW-001", "farm-two"), null);
});

test("lists farm-scoped animals with milk, health, and reminder summaries", async () => {
  const animal = await getAnimalByTagAsync("COW-001", "farm-one");
  assert.ok(animal);
  db.prepare("INSERT INTO milk_records (animal_id, farm_id, record_date, quantity_litres) VALUES (?, ?, ?, ?)")
    .run(animal.id, "farm-one", "2026-12-05", 8.5);
  db.prepare("INSERT INTO health_records (animal_id, farm_id, record_date, category, title, description) VALUES (?, ?, ?, ?, ?, ?)")
    .run(animal.id, "farm-one", "2026-12-05", "Routine", "Vaccination", "Annual vaccination");
  db.prepare("INSERT INTO reminders (animal_id, farm_id, title, category, due_date, status) VALUES (?, ?, ?, ?, ?, 'pending')")
    .run(animal.id, "farm-one", "Deworming", "Health", "2026-12-01");
  const animals = await listAnimalsAsync({}, "farm-one");
  assert.equal(animals.length, 1);
  assert.equal(animals[0].latestMilkLitres, 8.5);
  assert.equal(animals[0].averageMilkLitres, 8.5);
  assert.equal(animals[0].pendingRemindersCount, 1);
  assert.equal(animals[0].overdueRemindersCount, 1);
  assert.equal(animals[0].recentHealthCount, 1);
  assert.equal(animals[0].latestHealthNote, "Vaccination");
  assert.equal((await listAnimalsAsync({}, "farm-two")).length, 0);
});

test("updates and deletes animals using both ID and farm scope", async () => {
  const animal = await getAnimalByTagAsync("COW-001", "farm-one");
  assert.ok(animal);
  const updated = await updateAnimalAsync(animal.id, { name: "Gauri Devi" }, "farm-one");
  assert.equal(updated?.name, "Gauri Devi");
  assert.equal(await updateAnimalAsync(animal.id, { name: "Wrong Farm" }, "farm-two"), null);
  assert.equal(await deleteAnimalAsync(animal.id, "farm-two"), false);
  assert.equal(await deleteAnimalAsync(animal.id, "farm-one"), true);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

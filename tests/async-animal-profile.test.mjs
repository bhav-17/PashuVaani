import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-animal-profile-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "profile.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const { getAnimalProfileDataAsync } = await import("../src/lib/repositories/async-animal-profile.ts");
const db = getDb();
db.prepare("INSERT INTO farms (id, name) VALUES ('farm-one', 'One'), ('farm-two', 'Two')").run();
db.prepare("INSERT INTO farm_profiles (farm_id, farmer_name) VALUES ('farm-one', 'Farmer One'), ('farm-two', 'Farmer Two')").run();

const animalId = Number(db.prepare(
  "INSERT INTO animals (farm_id, name, tag_number, species, breed, gender) VALUES ('farm-one', 'Gauri', 'COW-001', 'Cow', 'Gir', 'Female') RETURNING id"
).get().id);
const otherAnimalId = Number(db.prepare(
  "INSERT INTO animals (farm_id, name, tag_number, species, breed, gender) VALUES ('farm-two', 'Moti', 'COW-001', 'Cow', 'Gir', 'Female') RETURNING id"
).get().id);

test("builds a farm-scoped animal profile with milk, health, reminder, and timeline data", async () => {
  db.prepare("INSERT INTO milk_records (farm_id, animal_id, record_date, quantity_litres, notes) VALUES ('farm-one', ?, '2026-12-04', 8, 'Morning'), ('farm-one', ?, '2026-12-05', 9, 'Evening')").run(animalId, animalId);
  db.prepare("INSERT INTO health_records (farm_id, animal_id, record_date, category, title, description, is_serious) VALUES ('farm-one', ?, '2026-12-03', 'Routine', 'Vaccination', 'Annual dose', 0)").run(animalId);
  db.prepare("INSERT INTO reminders (farm_id, animal_id, title, category, due_date, status, notes) VALUES ('farm-one', ?, 'Deworming', 'Health', '2026-12-01', 'pending', 'Check dosage')").run(animalId);

  const profile = await getAnimalProfileDataAsync(animalId, "farm-one");
  assert.ok(profile);
  assert.equal(profile.animal.name, "Gauri");
  assert.equal(profile.stats.totalMilkLitres, 17);
  assert.equal(profile.stats.recordedMilkDays, 2);
  assert.equal(profile.stats.averageMilkLitres, 8.5);
  assert.equal(profile.stats.latestMilkLitres, 9);
  assert.equal(profile.stats.pendingReminders, 1);
  assert.equal(profile.stats.overdueReminders, 1);
  assert.equal(profile.stats.healthRecordsCount, 1);
  assert.equal(profile.healthRecords[0].title, "Vaccination");
  assert.equal(profile.milkRecords.length, 2);
  assert.equal(profile.reminders.length, 1);
  assert.ok(profile.timeline.some((event) => event.type === "milk"));
  assert.ok(profile.timeline.some((event) => event.type === "health"));
  assert.equal(profile.milkTrend14Days.length, 14);
});

test("does not reveal another farm's animal profile by ID", async () => {
  assert.equal(await getAnimalProfileDataAsync(animalId, "farm-two"), null);
  const own = await getAnimalProfileDataAsync(otherAnimalId, "farm-two");
  assert.equal(own?.animal.name, "Moti");
  assert.equal(own?.milkRecords.length, 0);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

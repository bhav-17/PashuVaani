import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-health-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "health.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const { createAnimalAsync } = await import("../src/lib/repositories/animals-repository.ts");
const {
  createHealthRecordAsync,
  deleteHealthRecordAsync,
  listHealthRecordsAsync,
} = await import("../src/lib/repositories/health-repository.ts");
const db = getDb();
db.prepare("INSERT INTO farms (id, name) VALUES ('farm-health-one', 'One'), ('farm-health-two', 'Two')").run();
const animal = await createAnimalAsync({
  name: "Gauri",
  tagNumber: "HEALTH-001",
  species: "Cow",
  breed: "Gir",
  gender: "Female",
  dateOfBirth: null,
  ageMonths: 36,
  weightKg: 390,
  photoUrl: null,
  notes: null,
}, "farm-health-one");

test("creates and lists health records within the selected farm", async () => {
  const record = await createHealthRecordAsync({
    animalId: animal.id,
    recordDate: "2026-12-05",
    category: "Vaccination",
    title: "FMD vaccination",
    description: "Annual vaccination completed.",
    isSerious: false,
    vetName: "Dr. Patel",
  }, "farm-health-one");
  assert.ok(record);
  assert.equal(record.animalName, "Gauri");
  assert.equal(record.vetName, "Dr. Patel");
  const records = await listHealthRecordsAsync({ search: "FMD" }, "farm-health-one");
  assert.equal(records.length, 1);
  assert.equal(records[0].title, "FMD vaccination");
  assert.equal((await listHealthRecordsAsync({}, "farm-health-two")).length, 0);
});

test("rejects cross-farm health record creation and deletion", async () => {
  const rejected = await createHealthRecordAsync({
    animalId: animal.id,
    recordDate: "2026-12-05",
    category: "Vaccination",
    title: "Cross farm",
    description: "Should not be saved.",
    isSerious: false,
    vetName: null,
  }, "farm-health-two");
  assert.equal(rejected, null);
  const [record] = await listHealthRecordsAsync({}, "farm-health-one");
  assert.equal(await deleteHealthRecordAsync(record.id, "farm-health-two"), false);
  assert.equal(await deleteHealthRecordAsync(record.id, "farm-health-one"), true);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-milk-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "milk.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const { getTodayISO } = await import("../src/lib/dates.ts");
const { createAnimalAsync } = await import("../src/lib/repositories/animals-repository.ts");
const {
  deleteMilkRecordAsync,
  getDailyMilkTrendAsync,
  getMilkRecordByAnimalAndDateAsync,
  getPerAnimalMilkSummaryAsync,
  listMilkRecordsAsync,
  recordDailyMilkAsync,
  updateMilkRecordAsync,
} = await import("../src/lib/repositories/milk-repository.ts");
const db = getDb();
db.prepare("INSERT INTO farms (id, name) VALUES ('farm-milk-one', 'One'), ('farm-milk-two', 'Two')").run();
const animal = await createAnimalAsync({
  name: "Gauri",
  tagNumber: "MILK-001",
  species: "Cow",
  breed: "Gir",
  gender: "Female",
  dateOfBirth: null,
  ageMonths: 36,
  weightKg: 390,
  photoUrl: null,
  notes: null,
}, "farm-milk-one");
const today = getTodayISO();
const input = {
  animalId: animal.id,
  recordDate: today,
  quantityLitres: 8.5,
  notes: "Morning milking",
};

test("creates a milk record and detects duplicates within a farm", async () => {
  const created = await recordDailyMilkAsync(input, "farm-milk-one");
  assert.equal(created.status, "created");
  if (created.status !== "created") return;
  assert.equal(created.record.quantityLitres, 8.5);
  assert.equal(created.record.animalName, "Gauri");

  const conflict = await recordDailyMilkAsync(input, "farm-milk-one");
  assert.equal(conflict.status, "conflict");
  if (conflict.status === "conflict") assert.equal(conflict.existing.id, created.record.id);

  const missing = await recordDailyMilkAsync(input, "farm-milk-two");
  assert.equal(missing.status, "not_found");
});

test("supports explicit replacement and scoped record updates", async () => {
  const replaced = await recordDailyMilkAsync({
    ...input,
    quantityLitres: 9,
    notes: "Evening correction",
    replaceExisting: true,
  }, "farm-milk-one");
  assert.equal(replaced.status, "updated");
  if (replaced.status !== "updated") return;
  assert.equal(replaced.record.quantityLitres, 9);
  assert.equal(replaced.record.notes, "Evening correction");

  assert.equal(await updateMilkRecordAsync(replaced.record.id, { quantityLitres: 9.5 }, "farm-milk-two"), null);
  const updated = await updateMilkRecordAsync(replaced.record.id, { quantityLitres: 9.5 }, "farm-milk-one");
  assert.equal(updated?.quantityLitres, 9.5);
});

test("returns farm-scoped milk lists, trends, and per-animal summaries", async () => {
  const records = await listMilkRecordsAsync({}, "farm-milk-one");
  assert.equal(records.length, 1);
  assert.equal((await listMilkRecordsAsync({}, "farm-milk-two")).length, 0);
  const trend = await getDailyMilkTrendAsync(14, animal.id, "farm-milk-one");
  assert.ok(trend.some((point) => point.date === today && point.totalLitres === 9.5));
  const summary = await getPerAnimalMilkSummaryAsync("farm-milk-one");
  assert.equal(summary.length, 1);
  assert.equal(summary[0].totalLitres, 9.5);
  assert.equal((await getMilkRecordByAnimalAndDateAsync(animal.id, today, "farm-milk-two")), null);
});

test("deletes only records belonging to the requested farm", async () => {
  const record = await getMilkRecordByAnimalAndDateAsync(animal.id, today, "farm-milk-one");
  assert.ok(record);
  assert.equal(await deleteMilkRecordAsync(record.id, "farm-milk-two"), false);
  assert.equal(await deleteMilkRecordAsync(record.id, "farm-milk-one"), true);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

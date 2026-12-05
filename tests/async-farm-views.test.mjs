import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-views-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "views.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const { getTodayISO } = await import("../src/lib/dates.ts");
const { createAnimalAsync } = await import("../src/lib/repositories/animals-repository.ts");
const { createHealthRecordAsync } = await import("../src/lib/repositories/health-repository.ts");
const { recordDailyMilkAsync } = await import("../src/lib/repositories/milk-repository.ts");
const { createReminderAsync } = await import("../src/lib/repositories/reminder-repository.ts");
const {
  getAnimalProfileDataAsync,
  getDashboardDataAsync,
  getTimelineEventsAsync,
} = await import("../src/lib/repositories/farm-views-repository.ts");
const db = getDb();
db.prepare("INSERT INTO farms (id, name, location) VALUES ('farm-views', 'View Farm', 'Anand')").run();
db.prepare("INSERT INTO farm_profiles (farm_id, farmer_name) VALUES ('farm-views', 'Asha')").run();
const animal = await createAnimalAsync({
  name: "Gauri",
  tagNumber: "VIEW-001",
  species: "Cow",
  breed: "Gir",
  gender: "Female",
  dateOfBirth: null,
  ageMonths: 48,
  weightKg: 410,
  photoUrl: null,
  notes: null,
}, "farm-views");
const today = getTodayISO();
await recordDailyMilkAsync({
  animalId: animal.id,
  recordDate: today,
  quantityLitres: 8,
  notes: "Morning",
}, "farm-views");
await createHealthRecordAsync({
  animalId: animal.id,
  recordDate: today,
  category: "Vaccination",
  title: "FMD",
  description: "Vaccination completed",
  isSerious: false,
  vetName: "Dr. Patel",
}, "farm-views");
await createReminderAsync({
  animalId: animal.id,
  title: "Deworming",
  category: "Health",
  dueDate: today,
  notes: null,
}, "farm-views");

test("builds an animal profile from async repositories", async () => {
  const profile = await getAnimalProfileDataAsync(animal.id, "farm-views");
  assert.ok(profile);
  assert.equal(profile.animal.name, "Gauri");
  assert.equal(profile.stats.totalMilkLitres, 8);
  assert.equal(profile.stats.recordedMilkDays, 1);
  assert.equal(profile.stats.healthRecordsCount, 1);
  assert.equal(profile.stats.pendingReminders, 1);
  assert.ok(profile.timeline.length >= 3);
});

test("builds a farm dashboard with scoped totals and recent activity", async () => {
  const dashboard = await getDashboardDataAsync("farm-views");
  assert.equal(dashboard.settings.farmName, "View Farm");
  assert.equal(dashboard.totals.totalAnimals, 1);
  assert.equal(dashboard.totals.todayMilkLitres, 8);
  assert.equal(dashboard.totals.todayMilkEntries, 1);
  assert.equal(dashboard.totals.pendingReminders, 1);
  assert.equal(dashboard.recentHealthRecords.length, 1);
  assert.equal(dashboard.animals[0].name, "Gauri");
});

test("limits timeline events after sorting newest-first", async () => {
  const events = await getTimelineEventsAsync({ limit: 2 }, "farm-views");
  assert.equal(events.length, 2);
  assert.ok(events[0].date >= events[1].date);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

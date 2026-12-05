import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-reminders-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "reminders.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const { getTodayISO } = await import("../src/lib/dates.ts");
const { createAnimalAsync } = await import("../src/lib/repositories/animals-repository.ts");
const {
  createReminderAsync,
  deleteReminderAsync,
  getReminderByIdAsync,
  listRemindersAsync,
  updateReminderAsync,
} = await import("../src/lib/repositories/reminder-repository.ts");
const db = getDb();
db.prepare("INSERT INTO farms (id, name) VALUES ('farm-reminder-one', 'One'), ('farm-reminder-two', 'Two')").run();
const animal = await createAnimalAsync({
  name: "Gauri",
  tagNumber: "REM-001",
  species: "Cow",
  breed: "Gir",
  gender: "Female",
  dateOfBirth: null,
  ageMonths: 36,
  weightKg: 390,
  photoUrl: null,
  notes: null,
}, "farm-reminder-one");

test("creates and lists reminders scoped to the selected farm", async () => {
  const reminder = await createReminderAsync({
    animalId: animal.id,
    title: "Deworming",
    category: "Health",
    dueDate: getTodayISO(),
    notes: "Use vet-approved medicine",
  }, "farm-reminder-one");
  assert.ok(reminder);
  assert.equal(reminder.animalName, "Gauri");
  assert.equal(reminder.status, "pending");
  assert.equal((await listRemindersAsync({ status: "today" }, "farm-reminder-one")).length, 1);
  assert.equal((await listRemindersAsync({}, "farm-reminder-two")).length, 0);
  assert.equal(await createReminderAsync({
    animalId: animal.id,
    title: "Cross farm",
    category: "Health",
    dueDate: getTodayISO(),
    notes: null,
  }, "farm-reminder-two"), null);
});

test("updates completion metadata and hides reminders from other farms", async () => {
  const [reminder] = await listRemindersAsync({}, "farm-reminder-one");
  assert.ok(reminder);
  assert.equal(await getReminderByIdAsync(reminder.id, "farm-reminder-two"), null);
  const completed = await updateReminderAsync(reminder.id, { status: "completed" }, "farm-reminder-one");
  assert.equal(completed?.status, "completed");
  assert.ok(completed?.completedAt);
  const reopened = await updateReminderAsync(reminder.id, { status: "pending" }, "farm-reminder-one");
  assert.equal(reopened?.status, "pending");
  assert.equal(reopened?.completedAt, null);
});

test("deletes only reminders belonging to the requested farm", async () => {
  const [reminder] = await listRemindersAsync({}, "farm-reminder-one");
  assert.ok(reminder);
  assert.equal(await deleteReminderAsync(reminder.id, "farm-reminder-two"), false);
  assert.equal(await deleteReminderAsync(reminder.id, "farm-reminder-one"), true);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

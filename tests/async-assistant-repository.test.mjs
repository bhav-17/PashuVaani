import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-assistant-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "assistant.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const { createAnimalAsync } = await import("../src/lib/repositories/animals-repository.ts");
const {
  clearAssistantTurnsAsync,
  listAssistantTurnsAsync,
  saveAssistantTurnAsync,
  updateAssistantTurnAsync,
} = await import("../src/lib/repositories/assistant-repository.ts");
const db = getDb();
db.prepare("INSERT INTO farms (id, name) VALUES ('assistant-farm-a', 'A'), ('assistant-farm-b', 'B')").run();
const animal = await createAnimalAsync({
  name: "Gauri",
  tagNumber: "ASSIST-001",
  species: "Cow",
  breed: "Gir",
  gender: "Female",
  dateOfBirth: null,
  ageMonths: 36,
  weightKg: 390,
  photoUrl: null,
  notes: null,
}, "assistant-farm-a");
let turnId;

test("saves a farm-scoped assistant turn with pending action data", async () => {
  turnId = await saveAssistantTurnAsync({
    animalId: animal.id,
    userText: "Gauri gave 8 litres",
    cleanedTranscript: "Gauri gave 8 litres",
    reply: "I understood 8 litres. Confirm?",
    language: "en",
    intent: "log_milk",
    aiMode: "local-nlu",
    facts: [{ label: "Animal", value: "Gauri (ASSIST-001)", source: "animal" }],
    safetyNotice: null,
    actionStatus: "pending",
    pendingAction: {
      type: "log_milk",
      animalId: animal.id,
      date: "2026-12-05",
      quantityLitres: 8,
      summary: "8 litres",
    },
  }, "assistant-farm-a");
  assert.ok(turnId > 0);
  const turns = await listAssistantTurnsAsync({ limit: 5 }, "assistant-farm-a");
  assert.equal(turns.length, 1);
  assert.equal(turns[0].matchedAnimal?.name, "Gauri");
  assert.equal(turns[0].pendingAction?.type, "log_milk");
  assert.equal((await listAssistantTurnsAsync({}, "assistant-farm-b")).length, 0);
});

test("updates a turn only inside the owning farm", async () => {
  assert.equal(await updateAssistantTurnAsync(turnId, { actionStatus: "confirmed", reply: "Saved." }, "assistant-farm-b"), false);
  assert.equal(await updateAssistantTurnAsync(turnId, {
    actionStatus: "confirmed",
    reply: "Saved 8 litres.",
    pendingAction: null,
  }, "assistant-farm-a"), true);
  const [turn] = await listAssistantTurnsAsync({}, "assistant-farm-a");
  assert.equal(turn.actionStatus, "confirmed");
  assert.equal(turn.pendingAction, null);
  assert.equal(turn.reply, "Saved 8 litres.");
});

test("clears only turns for the requested farm and optional animal", async () => {
  await saveAssistantTurnAsync({
    animalId: null,
    userText: "hello",
    cleanedTranscript: null,
    reply: "hello",
    language: "en",
    intent: "clarify",
    aiMode: "local-nlu",
    facts: [],
    safetyNotice: null,
    actionStatus: null,
    pendingAction: null,
  }, "assistant-farm-b");
  assert.equal(await clearAssistantTurnsAsync(undefined, "assistant-farm-b"), 1);
  assert.equal((await listAssistantTurnsAsync({}, "assistant-farm-b")).length, 0);
  assert.equal(await clearAssistantTurnsAsync(animal.id, "assistant-farm-a"), 1);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

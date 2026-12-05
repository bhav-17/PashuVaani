import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-settings-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "settings.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const {
  getFarmSettingsAsync,
  updateFarmSettingsAsync,
} = await import("../src/lib/repositories/settings-repository.ts");
const db = getDb();
db.prepare("INSERT INTO farms (id, name, location) VALUES (?, ?, ?)").run(
  "farm-settings-test", "Old Farm", "Old Village"
);
db.prepare("INSERT INTO farm_profiles (farm_id, farmer_name) VALUES (?, ?)").run(
  "farm-settings-test", "Old Farmer"
);

test("reads settings from the active farm's profile", async () => {
  const settings = await getFarmSettingsAsync("farm-settings-test");
  assert.equal(settings.farmName, "Old Farm");
  assert.equal(settings.farmerName, "Old Farmer");
  assert.equal(settings.villageLocation, "Old Village");
  assert.equal(settings.defaultLanguage, "en");
  assert.equal(settings.speechEnabled, true);
});

test("updates farm and profile settings atomically", async () => {
  const updated = await updateFarmSettingsAsync({
    farmName: "Green Valley Dairy",
    farmerName: "Asha",
    villageLocation: "Anand",
    defaultLanguage: "hi",
    speechEnabled: false,
  }, "farm-settings-test");

  assert.equal(updated.farmName, "Green Valley Dairy");
  assert.equal(updated.farmerName, "Asha");
  assert.equal(updated.villageLocation, "Anand");
  assert.equal(updated.defaultLanguage, "hi");
  assert.equal(updated.speechEnabled, false);
});

test("does not silently update a missing farm", async () => {
  await assert.rejects(() => updateFarmSettingsAsync({
    farmName: "Missing",
    farmerName: "Missing",
    villageLocation: "",
    defaultLanguage: "en",
    speechEnabled: true,
  }, "not-a-farm"), /not found/);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

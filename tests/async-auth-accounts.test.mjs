import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-auth-accounts-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "accounts.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb, LEGACY_FARM_ID } = await import("../src/lib/db.ts");
const {
  createAccountAsync,
  findUserForLoginAsync,
  listUserFarmsAsync,
} = await import("../src/lib/auth/accounts.ts");
const db = getDb();
db.prepare(
  "INSERT INTO animals (farm_id, name, tag_number, species) VALUES (?, ?, ?, ?)"
).run(LEGACY_FARM_ID, "Gauri", "COW-001", "Cow");

const firstInput = {
  name: "Asha",
  email: "asha@example.test",
  passwordHash: "scrypt$first",
  farmName: "Asha Dairy",
  location: "Anand",
};
const secondInput = {
  name: "Ravi",
  email: "ravi@example.test",
  passwordHash: "scrypt$second",
  farmName: "Ravi Dairy",
  location: "Nadiad",
};

test("first async signup claims the legacy farm without losing existing animals", async () => {
  const account = await createAccountAsync(firstInput);
  assert.ok(account);
  assert.equal(account.farm.id, LEGACY_FARM_ID);
  const animal = db.prepare(
    "SELECT name FROM animals WHERE farm_id = ? AND tag_number = ?"
  ).get(LEGACY_FARM_ID, "COW-001");
  assert.equal(animal.name, "Gauri");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM farm_members WHERE farm_id = ?").get(LEGACY_FARM_ID).count, 1);
});

test("subsequent signups receive separate farms and login lookup is case-insensitive", async () => {
  const account = await createAccountAsync(secondInput);
  assert.ok(account);
  assert.notEqual(account.farm.id, LEGACY_FARM_ID);
  const user = await findUserForLoginAsync("RAVI@EXAMPLE.TEST");
  assert.equal(user?.id, account.user.id);
  assert.equal(user?.passwordHash, "scrypt$second");
  assert.equal(user?.emailVerified, false);
  const farms = await listUserFarmsAsync(account.user.id);
  assert.equal(farms.length, 1);
  assert.equal(farms[0].role, "owner");
  assert.equal(farms[0].id, account.farm.id);
});

test("concurrent duplicate email signups create only one account", async () => {
  const input = {
    name: "Concurrent",
    email: "same@example.test",
    passwordHash: "scrypt$concurrent",
    farmName: "Concurrent Farm",
    location: "",
  };
  const results = await Promise.all([
    createAccountAsync(input),
    createAccountAsync({ ...input, email: "SAME@example.test" }),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users WHERE email = ? COLLATE NOCASE").get(input.email).count, 1);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

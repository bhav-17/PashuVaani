import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { randomUUID } from "node:crypto";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-audit-"));
process.env.NODE_ENV = "production";
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "audit.sqlite");

const { getDb, LEGACY_FARM_ID } = await import("../src/lib/db.ts");
const { recordFarmAuditEvent, listFarmAuditEvents } = await import("../src/lib/auth/audit-log.ts");
const db = getDb();
const userId = randomUUID();
db.prepare("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)").run(
  userId, "Audit Farmer", "audit@example.com", "scrypt$test"
);
db.prepare("INSERT INTO farm_members (farm_id, user_id, role) VALUES (?, ?, 'owner')").run(
  LEGACY_FARM_ID, userId
);

test("records a farm-scoped event with actor and entity context", () => {
  const id = recordFarmAuditEvent({
    farmId: LEGACY_FARM_ID,
    actorUserId: userId,
    action: "animal.created",
    entityType: "animal",
    entityId: 17,
    metadata: { animalName: "Gauri", tagNumber: "COW-001" },
  });
  const event = listFarmAuditEvents(LEGACY_FARM_ID).find((item) => item.id === id);
  assert.ok(event);
  assert.equal(event.id, id);
  assert.equal(event.farmId, LEGACY_FARM_ID);
  assert.equal(event.actorUserId, userId);
  assert.equal(event.action, "animal.created");
  assert.equal(event.entityId, "17");
  assert.equal(event.metadata.animalName, "Gauri");
});

test("removes credentials and personal identifiers from audit metadata", () => {
  recordFarmAuditEvent({
    farmId: LEGACY_FARM_ID,
    actorUserId: userId,
    action: "settings.updated",
    entityType: "farm",
    metadata: {
      changedField: "farmName",
      email: "farmer@example.com",
      resetToken: "should-not-be-stored",
      apiSecret: "should-not-be-stored",
      visible: true,
    },
  });
  const event = listFarmAuditEvents(LEGACY_FARM_ID).find((item) => item.action === "settings.updated");
  assert.ok(event);
  assert.equal(event.metadata.changedField, "farmName");
  assert.equal(event.metadata.visible, true);
  assert.equal("email" in event.metadata, false);
  assert.equal("resetToken" in event.metadata, false);
  assert.equal("apiSecret" in event.metadata, false);
});

test("limits audit queries to the requested farm and a bounded page size", () => {
  recordFarmAuditEvent({
    farmId: LEGACY_FARM_ID,
    actorUserId: userId,
    action: "milk.created",
    entityType: "milk_record",
  });
  const events = listFarmAuditEvents(LEGACY_FARM_ID, { limit: 1 });
  assert.equal(events.length, 1);
  const oversized = listFarmAuditEvents(LEGACY_FARM_ID, { limit: 1_000 });
  assert.ok(oversized.length <= 100);
  assert.ok(oversized.every((event) => event.farmId === LEGACY_FARM_ID));
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

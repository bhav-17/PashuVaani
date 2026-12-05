import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const directory = mkdtempSync(path.join(os.tmpdir(), "pashuvaani-sessions-"));
process.env.NODE_ENV = "test";
process.env.PASHUVAANI_DATABASE_PROVIDER = "sqlite";
process.env.PASHUVAANI_DB_PATH = path.join(directory, "sessions.sqlite");
process.env.PASHUVAANI_SEED_DEMO_DATA = "false";

const { getDb } = await import("../src/lib/db.ts");
const {
  createUserSessionRecordAsync,
  destroySessionForTokenAsync,
  getAuthenticatedFarmContextByTokenAsync,
  getAuthenticatedUserByTokenAsync,
  setActiveFarmForTokenAsync,
} = await import("../src/lib/auth/session.ts");
const db = getDb();
const userId = randomUUID();
db.prepare("INSERT INTO users (id, name, email, password_hash, email_verified) VALUES (?, ?, ?, ?, 1)")
  .run(userId, "Asha", "asha-session@example.test", "scrypt$hash");
db.prepare("INSERT INTO farms (id, name, location) VALUES ('session-farm-a', 'A', 'Anand'), ('session-farm-b', 'B', 'Nadiad'), ('session-farm-c', 'C', 'Surat')").run();
db.prepare("INSERT INTO farm_members (farm_id, user_id, role) VALUES ('session-farm-a', ?, 'owner'), ('session-farm-b', ?, 'worker')")
  .run(userId, userId);

let session;

test("creates an opaque session and stores only its hash", async () => {
  session = await createUserSessionRecordAsync(userId, "test-agent");
  assert.ok(session.token.length >= 40);
  const row = db.prepare("SELECT token_hash, active_farm_id, user_agent FROM user_sessions WHERE token_hash = ?")
    .get(createHash("sha256").update(session.token).digest("hex"));
  assert.ok(row);
  assert.notEqual(row.token_hash, session.token);
  assert.equal(row.active_farm_id, "session-farm-a");
  assert.equal(row.user_agent, "test-agent");
});

test("loads authenticated user and active farm context", async () => {
  const user = await getAuthenticatedUserByTokenAsync(session.token);
  assert.equal(user?.id, userId);
  assert.equal(user?.emailVerified, true);
  const context = await getAuthenticatedFarmContextByTokenAsync(session.token);
  assert.equal(context?.farm.id, "session-farm-a");
  assert.equal(context?.farm.role, "owner");
});

test("switches only to a farm where the user is a member", async () => {
  assert.equal(await setActiveFarmForTokenAsync(session.token, "session-farm-b"), true);
  assert.equal(await setActiveFarmForTokenAsync(session.token, "session-farm-c"), false);
  const context = await getAuthenticatedFarmContextByTokenAsync(session.token);
  assert.equal(context?.farm.id, "session-farm-b");
  assert.equal(context?.farm.role, "worker");
});

test("revokes the session and rejects later lookups", async () => {
  await destroySessionForTokenAsync(session.token);
  assert.equal(await getAuthenticatedUserByTokenAsync(session.token), null);
  assert.equal(await getAuthenticatedFarmContextByTokenAsync(session.token), null);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});

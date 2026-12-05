import assert from "node:assert/strict";
import test from "node:test";

const { hasFarmPermission, getFarmPermissions } =
  await import("../src/lib/auth/permissions.ts");

test("owners and managers can administer farm operations", () => {
  for (const role of ["owner", "manager"]) {
    assert.equal(hasFarmPermission(role, "animals:write"), true);
    assert.equal(hasFarmPermission(role, "settings:write"), true);
    assert.equal(hasFarmPermission(role, "milk:write"), true);
    assert.equal(hasFarmPermission(role, "health:write"), true);
    assert.equal(hasFarmPermission(role, "health:delete"), true);
    assert.equal(hasFarmPermission(role, "reminders:write"), true);
    assert.equal(hasFarmPermission(role, "reminders:delete"), true);
  }
});

test("workers can record milk and reminders but cannot change herd or settings", () => {
  assert.equal(hasFarmPermission("worker", "animals:read"), true);
  assert.equal(hasFarmPermission("worker", "milk:write"), true);
  assert.equal(hasFarmPermission("worker", "reminders:write"), true);
  assert.equal(hasFarmPermission("worker", "animals:write"), false);
  assert.equal(hasFarmPermission("worker", "health:write"), false);
  assert.equal(hasFarmPermission("worker", "health:delete"), false);
  assert.equal(hasFarmPermission("worker", "settings:write"), false);
  assert.equal(hasFarmPermission("worker", "reminders:delete"), false);
  assert.equal(hasFarmPermission("worker", "farm:members:manage"), false);
});

test("vets can read herd data and create health records without farm administration", () => {
  assert.equal(hasFarmPermission("vet", "animals:read"), true);
  assert.equal(hasFarmPermission("vet", "health:read"), true);
  assert.equal(hasFarmPermission("vet", "health:write"), true);
  assert.equal(hasFarmPermission("vet", "health:delete"), false);
  assert.equal(hasFarmPermission("vet", "milk:read"), false);
  assert.equal(hasFarmPermission("vet", "milk:write"), false);
  assert.equal(hasFarmPermission("vet", "animals:write"), false);
  assert.equal(hasFarmPermission("vet", "settings:write"), false);
  assert.equal(hasFarmPermission("vet", "reminders:delete"), false);
});

test("all farm roles can use the assistant but only owner can manage membership", () => {
  for (const role of ["owner", "manager", "worker", "vet"]) {
    assert.equal(hasFarmPermission(role, "assistant:use"), true);
  }
  assert.equal(hasFarmPermission("owner", "farm:members:manage"), true);
  assert.equal(hasFarmPermission("manager", "farm:members:manage"), false);
  assert.equal(hasFarmPermission("worker", "farm:members:manage"), false);
  assert.equal(hasFarmPermission("vet", "farm:members:manage"), false);
});

test("role permission lists are immutable from the caller's perspective", () => {
  const permissions = getFarmPermissions("worker");
  assert.ok(permissions.includes("milk:write"));
  assert.ok(!permissions.includes("settings:write"));
  permissions.push("settings:write");
  assert.ok(!getFarmPermissions("worker").includes("settings:write"));
});

test("assistant write actions respect the member role", async () => {
  const { canExecuteAssistantAction } = await import("../src/lib/auth/permissions.ts");
  assert.equal(canExecuteAssistantAction("worker", "log_milk"), true);
  assert.equal(canExecuteAssistantAction("worker", "create_reminder"), true);
  assert.equal(canExecuteAssistantAction("worker", "log_health"), false);
  assert.equal(canExecuteAssistantAction("vet", "log_health"), true);
  assert.equal(canExecuteAssistantAction("vet", "log_milk"), false);
  assert.equal(canExecuteAssistantAction("vet", "create_reminder"), false);
  assert.equal(canExecuteAssistantAction("owner", "log_health"), true);
  assert.equal(canExecuteAssistantAction("manager", "create_reminder"), true);
  assert.equal(canExecuteAssistantAction("owner", "admin"), false);
});

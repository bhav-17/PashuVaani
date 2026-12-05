import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseConfig } from "../src/lib/db/config.ts";

test("defaults to local SQLite without requiring secrets", () => {
  const config = getDatabaseConfig({}, "/app");
  assert.deepEqual(config, {
    provider: "sqlite",
    filePath: "/app/data/pashuvaani.db",
  });
});

test("resolves relative and absolute SQLite paths", () => {
  assert.equal(
    getDatabaseConfig({ PASHUVAANI_DB_PATH: "./tmp/farm.db" }, "/app").filePath,
    "/app/tmp/farm.db"
  );
  assert.equal(
    getDatabaseConfig({ PASHUVAANI_DB_PATH: "/data/farm.db" }, "/app").filePath,
    "/data/farm.db"
  );
});

test("selects Turso only when explicitly requested and fully configured", () => {
  const config = getDatabaseConfig({
    PASHUVAANI_DATABASE_PROVIDER: "turso",
    TURSO_DATABASE_URL: "libsql://farm-db.turso.io",
    TURSO_AUTH_TOKEN: "test-token",
  });
  assert.equal(config.provider, "turso");
  if (config.provider === "turso") {
    assert.equal(config.url, "https://farm-db.turso.io");
    assert.equal(config.authToken, "test-token");
  }
});

test("fails closed for incomplete Turso configuration", () => {
  assert.throws(
    () => getDatabaseConfig({ PASHUVAANI_DATABASE_PROVIDER: "turso" }),
    /TURSO_DATABASE_URL and TURSO_AUTH_TOKEN/
  );
  assert.throws(
    () => getDatabaseConfig({
      PASHUVAANI_DATABASE_PROVIDER: "turso",
      TURSO_DATABASE_URL: "libsql://farm-db.turso.io",
    }),
    /TURSO_DATABASE_URL and TURSO_AUTH_TOKEN/
  );
});

test("rejects unsupported provider names", () => {
  assert.throws(
    () => getDatabaseConfig({ PASHUVAANI_DATABASE_PROVIDER: "postgres" }),
    /either 'sqlite' or 'turso'/
  );
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { MIGRATION_TABLES, verifyTursoMigration } from "../scripts/verify-turso-migration.ts";

function sourceDatabase() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pashuvaani-verify-"));
  const file = path.join(directory, "source.sqlite");
  const db = new DatabaseSync(file);
  for (const table of MIGRATION_TABLES) {
    db.exec(`CREATE TABLE "${table}" (id TEXT PRIMARY KEY)`);
    db.prepare(`INSERT INTO "${table}" (id) VALUES (?)`).run(`${table}-1`);
  }
  db.close();
  return { directory, file };
}

function targetDatabase(counts, foreignKeyErrors = []) {
  return {
    execute: async (sql) => {
      if (sql === "PRAGMA foreign_key_check") {
        return { rows: foreignKeyErrors, columns: [], rowsAffected: 0, lastInsertRowid: null };
      }
      const table = sql.match(/FROM "([^"]+)"/)?.[1];
      if (!table) throw new Error("Unexpected SQL");
      return {
        rows: [{ count: counts[table] }],
        columns: ["count"],
        rowsAffected: 0,
        lastInsertRowid: null,
      };
    },
  };
}

test("verifies every migrated table count and both databases' foreign keys", async () => {
  const source = sourceDatabase();
  try {
    const counts = Object.fromEntries(MIGRATION_TABLES.map((table) => [table, 1]));
    const result = await verifyTursoMigration(source.file, targetDatabase(counts));
    assert.equal(result.ok, true);
    assert.equal(result.tables.length, MIGRATION_TABLES.length);
    assert.ok(result.tables.every((table) => table.matches));
    assert.equal(result.sourceForeignKeyErrors, 0);
    assert.equal(result.targetForeignKeyErrors, 0);
  } finally {
    fs.rmSync(source.directory, { recursive: true, force: true });
  }
});

test("reports row-count drift and remote foreign-key errors without hiding them", async () => {
  const source = sourceDatabase();
  try {
    const counts = Object.fromEntries(MIGRATION_TABLES.map((table) => [table, 1]));
    counts.animals = 0;
    const result = await verifyTursoMigration(
      source.file,
      targetDatabase(counts, [{ table: "animals", rowid: 1 }])
    );
    assert.equal(result.ok, false);
    assert.equal(result.tables.find((table) => table.table === "animals").matches, false);
    assert.equal(result.targetForeignKeyErrors, 1);
  } finally {
    fs.rmSync(source.directory, { recursive: true, force: true });
  }
});

test("rejects unsafe row-count values from the target", async () => {
  const source = sourceDatabase();
  try {
    const counts = Object.fromEntries(MIGRATION_TABLES.map((table) => [table, 1]));
    counts.users = Number.MAX_SAFE_INTEGER + 1;
    await assert.rejects(
      () => verifyTursoMigration(source.file, targetDatabase(counts)),
      /invalid row count/
    );
  } finally {
    fs.rmSync(source.directory, { recursive: true, force: true });
  }
});

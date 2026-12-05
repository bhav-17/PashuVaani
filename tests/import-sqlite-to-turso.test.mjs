import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { MIGRATION_TABLES } from "../scripts/verify-turso-migration.ts";
import { importSqliteToTurso } from "../scripts/import-sqlite-to-turso.ts";

function createSource() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pashuvaani-import-"));
  const file = path.join(directory, "source.sqlite");
  const db = new DatabaseSync(file);
  for (const table of MIGRATION_TABLES) {
    db.exec(`CREATE TABLE "${table}" (id TEXT PRIMARY KEY, label TEXT NOT NULL, payload BLOB)`);
    db.prepare(`INSERT INTO "${table}" (id, label, payload) VALUES (?, ?, ?)`)
      .run(`${table}-1`, table, Buffer.from([1, 2, 3]));
  }
  db.close();
  return { directory, file };
}

function fakeTarget(initial = {}) {
  const tables = new Map(MIGRATION_TABLES.map((name) => [name, [...(initial[name] ?? [])]]));
  const execute = async (sql, args = []) => {
    const countTable = sql.match(/SELECT COUNT\(\*\) AS count FROM "([^"]+)"/)?.[1];
    if (countTable) return {
      rows: [{ count: tables.get(countTable).length }],
      columns: ["count"],
      rowsAffected: 0,
      lastInsertRowid: null,
    };
    const match = sql.match(/INSERT INTO "([^"]+)" \(([^)]+)\) VALUES /);
    if (!match) throw new Error(`Unexpected SQL: ${sql}`);
    const table = match[1];
    const columns = match[2].split(", ").map((column) => column.replaceAll('"', ""));
    const row = Object.fromEntries(columns.map((column, index) => [column, args[index]]));
    tables.get(table).push(row);
    return { rows: [], columns: [], rowsAffected: 1, lastInsertRowid: null };
  };
  return {
    tables,
    execute,
    transaction: async (work) => {
      const before = new Map([...tables].map(([key, rows]) => [key, [...rows]]));
      try {
        return await work({ execute });
      } catch (error) {
        for (const [key, rows] of before) tables.set(key, rows);
        throw error;
      }
    },
  };
}

test("imports all application tables while preserving IDs, values, and binary fields", async () => {
  const source = createSource();
  const target = fakeTarget();
  try {
    const result = await importSqliteToTurso(source.file, target);
    assert.equal(result.tables.length, MIGRATION_TABLES.length);
    assert.equal(result.totalRowsImported, MIGRATION_TABLES.length);
    for (const table of MIGRATION_TABLES) {
      const [row] = target.tables.get(table);
      assert.equal(row.id, `${table}-1`);
      assert.equal(row.label, table);
      assert.deepEqual([...row.payload], [1, 2, 3]);
    }
  } finally {
    fs.rmSync(source.directory, { recursive: true, force: true });
  }
});

test("refuses to import into a target containing any application data", async () => {
  const source = createSource();
  const target = fakeTarget({ animals: [{ id: "already-there" }] });
  try {
    await assert.rejects(
      () => importSqliteToTurso(source.file, target),
      /target is not empty: animals/
    );
    assert.equal(target.tables.get("farms").length, 0);
  } finally {
    fs.rmSync(source.directory, { recursive: true, force: true });
  }
});

test("rejects a source with missing application tables before writing", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pashuvaani-import-"));
  const file = path.join(directory, "partial.sqlite");
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE farms (id TEXT PRIMARY KEY)");
  db.close();
  const target = fakeTarget();
  try {
    await assert.rejects(
      () => importSqliteToTurso(file, target),
      /missing table/
    );
    assert.ok([...target.tables.values()].every((rows) => rows.length === 0));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

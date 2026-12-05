import assert from "node:assert/strict";
import test from "node:test";
import { runTursoMigrations } from "../src/lib/db/migrations.ts";

function createFakeDatabase() {
  const migrations = new Map();
  const executed = [];
  const database = {
    execute: async (sql, args = []) => {
      executed.push({ sql, args });
      return { rows: [], columns: [], rowsAffected: 0, lastInsertRowid: null };
    },
    transaction: async (work) => {
      const before = new Map(migrations);
      const tx = {
        execute: async (sql, args = []) => {
          executed.push({ sql, args });
          if (sql.startsWith("SELECT checksum")) {
            const row = migrations.get(args[0]);
            return {
              rows: row ? [{ checksum: row.checksum }] : [],
              columns: ["checksum"],
              rowsAffected: 0,
              lastInsertRowid: null,
            };
          }
          if (sql.startsWith("INSERT INTO pashuvaani_schema_migrations")) {
            migrations.set(args[0], { name: args[1], checksum: args[2] });
          }
          return { rows: [], columns: [], rowsAffected: 1, lastInsertRowid: null };
        },
      };
      try {
        return await work(tx);
      } catch (error) {
        migrations.clear();
        for (const [key, value] of before) migrations.set(key, value);
        throw error;
      }
    },
  };
  return { database, migrations, executed };
}

const migration = {
  id: "0001_core-tables",
  name: "Create core tables",
  statements: [
    "CREATE TABLE farms (id TEXT PRIMARY KEY)",
    "CREATE TABLE animals (id INTEGER PRIMARY KEY, farm_id TEXT NOT NULL)",
  ],
};

test("applies ordered migrations and skips previously applied migrations", async () => {
  const fake = createFakeDatabase();
  const later = {
    id: "0002_indexes",
    name: "Add indexes",
    statements: ["CREATE INDEX idx_animals_farm ON animals(farm_id)"],
  };

  const first = await runTursoMigrations(fake.database, [later, migration]);
  assert.deepEqual(first.applied, ["0001_core-tables", "0002_indexes"]);
  assert.deepEqual(first.skipped, []);

  const second = await runTursoMigrations(fake.database, [migration, later]);
  assert.deepEqual(second.applied, []);
  assert.deepEqual(second.skipped, ["0001_core-tables", "0002_indexes"]);
});

test("refuses to silently accept a modified applied migration", async () => {
  const fake = createFakeDatabase();
  await runTursoMigrations(fake.database, [migration]);
  await assert.rejects(
    () => runTursoMigrations(fake.database, [{
      ...migration,
      statements: [...migration.statements, "CREATE TABLE unsafe (id TEXT)"],
    }]),
    /has changed after being applied/
  );
});

test("rolls back migration statements when a migration fails", async () => {
  const fake = createFakeDatabase();
  const failingDatabase = {
    ...fake.database,
    transaction: async (work) => {
      const tx = {
        execute: async (sql, args = []) => {
          if (sql.startsWith("SELECT checksum")) {
            return { rows: [], columns: [], rowsAffected: 0, lastInsertRowid: null };
          }
          if (sql.includes("BROKEN")) throw new Error("SQL syntax error");
          return { rows: [], columns: [], rowsAffected: 0, lastInsertRowid: null };
        },
      };
      return work(tx);
    },
  };
  await assert.rejects(
    () => runTursoMigrations(failingDatabase, [{
      id: "0001_broken",
      name: "Broken migration",
      statements: ["CREATE TABLE okay (id TEXT)", "BROKEN SQL"],
    }]),
    /SQL syntax error/
  );
});

test("validates migration IDs, duplicate IDs, and empty statements", async () => {
  const fake = createFakeDatabase();
  await assert.rejects(
    () => runTursoMigrations(fake.database, [{ ...migration, id: "latest" }]),
    /Invalid migration ID/
  );
  await assert.rejects(
    () => runTursoMigrations(fake.database, [migration, migration]),
    /Duplicate migration ID/
  );
  await assert.rejects(
    () => runTursoMigrations(fake.database, [{ ...migration, statements: [""] }]),
    /empty SQL statement/
  );
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { backupSqliteDatabase } from "../scripts/backup-sqlite.ts";

test("creates a consistent, integrity-checked SQLite backup", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pashuvaani-backup-"));
  const source = path.join(directory, "source.sqlite");
  const destination = path.join(directory, "nested", "backup.sqlite");
  const db = new DatabaseSync(source);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("CREATE TABLE farms (id TEXT PRIMARY KEY, name TEXT NOT NULL)");
  db.exec("CREATE TABLE animals (id INTEGER PRIMARY KEY, farm_id TEXT NOT NULL REFERENCES farms(id), name TEXT NOT NULL)");
  db.prepare("INSERT INTO farms (id, name) VALUES (?, ?)").run("farm-a", "A");
  db.prepare("INSERT INTO animals (farm_id, name) VALUES (?, ?)").run("farm-a", "Gauri");
  db.close();

  const result = backupSqliteDatabase(source, destination);
  assert.equal(result.integrity, "ok");
  assert.ok(result.bytes > 0);
  const copy = new DatabaseSync(destination);
  assert.equal(copy.prepare("SELECT name FROM animals").get().name, "Gauri");
  assert.deepEqual(copy.prepare("PRAGMA foreign_key_check").all(), []);
  copy.close();
  assert.equal(fs.statSync(destination).mode & 0o777, 0o600);
  fs.rmSync(directory, { recursive: true, force: true });
});

test("refuses to overwrite a backup and refuses source-as-destination", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pashuvaani-backup-"));
  const source = path.join(directory, "source.sqlite");
  const db = new DatabaseSync(source);
  db.exec("CREATE TABLE sample (id INTEGER PRIMARY KEY)");
  db.close();

  assert.throws(() => backupSqliteDatabase(source, source), /different from the source/);
  const destination = path.join(directory, "backup.sqlite");
  backupSqliteDatabase(source, destination);
  assert.throws(() => backupSqliteDatabase(source, destination), /already exists/);
  fs.rmSync(directory, { recursive: true, force: true });
});

test("rejects missing and corrupt SQLite sources", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pashuvaani-backup-"));
  assert.throws(
    () => backupSqliteDatabase(path.join(directory, "missing.sqlite"), path.join(directory, "copy.sqlite")),
    /does not exist/
  );
  const corrupt = path.join(directory, "corrupt.sqlite");
  fs.writeFileSync(corrupt, "not a sqlite database");
  assert.throws(
    () => backupSqliteDatabase(corrupt, path.join(directory, "copy.sqlite"))
  );
  fs.rmSync(directory, { recursive: true, force: true });
});

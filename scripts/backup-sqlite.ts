import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

export interface SqliteBackupResult {
  sourcePath: string;
  destinationPath: string;
  integrity: "ok";
  bytes: number;
}

export function backupSqliteDatabase(
  sourcePath: string,
  destinationPath: string
): SqliteBackupResult {
  const source = path.resolve(sourcePath);
  const destination = path.resolve(destinationPath);

  if (source === destination) {
    throw new Error("Backup destination must be different from the source database.");
  }
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
    throw new Error("Source SQLite database does not exist.");
  }
  if (fs.existsSync(destination)) {
    throw new Error("Backup destination already exists; refusing to overwrite it.");
  }

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const db = new DatabaseSync(source);
  try {
    const integrity = db.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    if (integrity.length !== 1 || integrity[0].integrity_check !== "ok") {
      throw new Error("Source SQLite database failed its integrity check.");
    }

    const foreignKeyErrors = db.prepare("PRAGMA foreign_key_check").all();
    if (foreignKeyErrors.length > 0) {
      throw new Error(`Source SQLite database contains ${foreignKeyErrors.length} foreign-key violation(s).`);
    }

    // VACUUM INTO produces a consistent snapshot, including committed WAL data.
    db.exec(`VACUUM INTO ${sqlString(destination)}`);
  } finally {
    db.close();
  }

  fs.chmodSync(destination, 0o600);
  const backupDb = new DatabaseSync(destination);
  try {
    const result = backupDb.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    if (result.length !== 1 || result[0].integrity_check !== "ok") {
      throw new Error("Created backup failed its integrity check.");
    }
    if (backupDb.prepare("PRAGMA foreign_key_check").all().length > 0) {
      throw new Error("Created backup contains foreign-key violations.");
    }
  } finally {
    backupDb.close();
  }

  return {
    sourcePath: source,
    destinationPath: destination,
    integrity: "ok",
    bytes: fs.statSync(destination).size,
  };
}

function main() {
  const args = process.argv.slice(2);
  const outputIndex = args.indexOf("--output");
  const output = outputIndex >= 0 ? args[outputIndex + 1] : undefined;
  if (!output || output.startsWith("--")) {
    throw new Error("Usage: npm run db:backup:sqlite -- --output ./backups/pashuvaani-YYYYMMDD.sqlite");
  }

  const source = process.env.PASHUVAANI_DB_PATH?.trim() || "./data/pashuvaani.db";
  const result = backupSqliteDatabase(source, output);
  process.stdout.write(
    `SQLite backup created: ${result.destinationPath} (${result.bytes} bytes; integrity: ${result.integrity})\n`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}

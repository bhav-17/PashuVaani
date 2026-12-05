import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { existsSync } from "node:fs";
import { INITIAL_TURSO_SCHEMA } from "../src/lib/db/migrations/0001_initial_schema.ts";
import { runTursoMigrations } from "../src/lib/db/migrations.ts";
import { importSqliteToTurso } from "../src/lib/db/sqlite-to-turso.ts";
import { getTursoClient } from "../src/lib/db/turso-client.ts";
import { createTursoDatabase } from "../src/lib/db/async-database.ts";
import { getDatabaseConfig } from "../src/lib/db/config.ts";

async function main() {
  const config = getDatabaseConfig();
  if (config.provider !== "turso") {
    throw new Error("Set PASHUVAANI_DATABASE_PROVIDER=turso before importing SQLite data.");
  }

  const sourcePath = path.resolve(
    process.env.PASHUVAANI_SQLITE_SOURCE_PATH?.trim() ||
    process.env.PASHUVAANI_DB_PATH?.trim() ||
    "./data/pashuvaani.db"
  );
  if (!existsSync(sourcePath)) {
    throw new Error(`SQLite source database does not exist: ${sourcePath}`);
  }
  const source = new DatabaseSync(sourcePath);
  try {
    const client = getTursoClient();
    await runTursoMigrations(client, [INITIAL_TURSO_SCHEMA]);
    const result = await importSqliteToTurso(source, createTursoDatabase(client));
    const imported = result.imported.reduce((sum, item) => sum + item.rows, 0);
    const skipped = result.skipped.reduce((sum, item) => sum + item.rows, 0);
    process.stdout.write(
      `SQLite → Turso migration complete. Imported ${imported} rows across ${result.imported.length} tables; verified ${skipped} previously imported rows across ${result.skipped.length} tables.\n`
    );
  } finally {
    source.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown migration error.";
  process.stderr.write(`SQLite to Turso migration failed: ${message}\n`);
  process.exitCode = 1;
});

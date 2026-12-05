import { DatabaseSync } from "node:sqlite";
import { getDatabaseConfig } from "../src/lib/db/config.ts";
import { getTursoClient } from "../src/lib/db/turso-client.ts";
import type { TursoHttpClient, TursoValue } from "../src/lib/db/turso-http.ts";
import { MIGRATION_TABLES } from "./verify-turso-migration.ts";

const INSERT_BATCH_PARAMETER_LIMIT = 800;

type ImportTransaction = {
  execute(sql: string, args?: TursoValue[]): Promise<unknown>;
};

type ImportTarget = Pick<TursoHttpClient, "execute" | "transaction">;

export interface ImportResult {
  tables: Array<{ table: string; rowsImported: number }>;
  totalRowsImported: number;
}

function toTursoValue(value: unknown): TursoValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") return value;
  if (typeof value === "boolean") return value;
  if (value instanceof Uint8Array) return new Uint8Array(value);
  throw new TypeError(`Unsupported SQLite value type: ${typeof value}`);
}

async function assertTargetEmpty(target: Pick<TursoHttpClient, "execute">): Promise<void> {
  for (const table of MIGRATION_TABLES) {
    const result = await target.execute<{ count: number | bigint }>(
      `SELECT COUNT(*) AS count FROM "${table}"`
    );
    const count = Number(result.rows[0]?.count);
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new Error(`Turso returned an invalid row count for ${table}.`);
    }
    if (count > 0) {
      throw new Error(`Turso target is not empty: ${table} already contains ${count} row(s). No data was imported.`);
    }
  }
}

function buildInsert(table: string, columns: string[], rows: unknown[][]): {
  sql: string;
  args: TursoValue[];
} {
  const columnSql = columns.map((column) => `"${column.replaceAll('"', '""')}"`).join(", ");
  const rowSql = `(${columns.map(() => "?").join(", ")})`;
  const sql = `INSERT INTO "${table}" (${columnSql}) VALUES ${rows.map(() => rowSql).join(", ")}`;
  return { sql, args: rows.flatMap((row) => row.map(toTursoValue)) };
}

export async function importSqliteToTurso(
  sourcePath: string,
  target: ImportTarget
): Promise<ImportResult> {
  const source = new DatabaseSync(sourcePath);
  try {
    const integrity = source.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    if (integrity.length !== 1 || integrity[0].integrity_check !== "ok") {
      throw new Error("Source SQLite database failed its integrity check.");
    }
    const foreignKeyErrors = source.prepare("PRAGMA foreign_key_check").all();
    if (foreignKeyErrors.length) {
      throw new Error(`Source SQLite database contains ${foreignKeyErrors.length} foreign-key violation(s).`);
    }

    await assertTargetEmpty(target);
    const tables: ImportResult["tables"] = [];

    for (const table of MIGRATION_TABLES) {
      const columns = (source.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map((column) => column.name);
      if (!columns.length) throw new Error(`Source SQLite database is missing table: ${table}.`);

      const parameterLimitRows = Math.max(1, Math.floor(INSERT_BATCH_PARAMETER_LIMIT / columns.length));
      let offset = 0;
      let imported = 0;
      while (true) {
        const rows = source.prepare(
          `SELECT * FROM "${table}" ORDER BY rowid LIMIT ? OFFSET ?`
        ).all(parameterLimitRows, offset) as Array<Record<string, unknown>>;
        if (!rows.length) break;

        const values = rows.map((row) => columns.map((column) => row[column]));
        const insert = buildInsert(table, columns, values);
        await target.transaction(async (transaction: ImportTransaction) => {
          await transaction.execute(insert.sql, insert.args);
        });
        imported += rows.length;
        offset += rows.length;
      }
      tables.push({ table, rowsImported: imported });
    }

    return {
      tables,
      totalRowsImported: tables.reduce((total, table) => total + table.rowsImported, 0),
    };
  } finally {
    source.close();
  }
}

async function main() {
  const config = getDatabaseConfig();
  if (config.provider !== "turso") {
    throw new Error("Set PASHUVAANI_DATABASE_PROVIDER=turso before importing data.");
  }
  const args = process.argv.slice(2);
  if (!args.includes("--confirm-empty-target")) {
    throw new Error("Import is destructive to an existing target. Re-run with --confirm-empty-target only after verifying the Turso database is empty.");
  }
  const sourceIndex = args.indexOf("--source");
  const sourcePath = sourceIndex >= 0 ? args[sourceIndex + 1] : process.env.PASHUVAANI_DB_PATH || "./data/pashuvaani.db";
  if (!sourcePath || sourcePath.startsWith("--")) {
    throw new Error("Usage: npm run db:import:turso -- --source ./data/pashuvaani.db --confirm-empty-target");
  }

  const result = await importSqliteToTurso(sourcePath, getTursoClient());
  for (const table of result.tables) {
    process.stdout.write(`${table.table}: ${table.rowsImported} row(s) imported\n`);
  }
  process.stdout.write(`Imported ${result.totalRowsImported} row(s) into Turso.\n`);
}

if (process.argv[1]?.endsWith("import-sqlite-to-turso.ts")) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown import error.";
    process.stderr.write(`Turso import failed: ${message}\n`);
    process.exitCode = 1;
  });
}

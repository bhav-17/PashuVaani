import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import type { MigrationDatabase } from "./migrations.ts";
import type { TursoValue } from "./turso-http.ts";

export interface SqliteSource {
  prepare(sql: string): {
    all(...args: unknown[]): unknown[];
    get(...args: unknown[]): unknown;
  };
}

const IMPORT_TABLES = [
  "farms",
  "users",
  "farm_members",
  "farm_profiles",
  "farm_settings",
  "animals",
  "health_records",
  "milk_records",
  "reminders",
  "assistant_turns",
  "user_sessions",
  "password_reset_tokens",
  "email_verification_tokens",
  "auth_rate_limits",
  "farm_audit_logs",
] as const;

const TENANT_TABLES = [
  "animals",
  "health_records",
  "milk_records",
  "reminders",
  "assistant_turns",
  "farm_audit_logs",
] as const;

interface SqliteColumn {
  name: string;
}

interface ImportLedgerRow {
  checksum: string;
  row_count: number;
}

export interface SqliteImportResult {
  imported: Array<{ table: string; rows: number }>;
  skipped: Array<{ table: string; rows: number }>;
}

function quoteIdentifier(value: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) {
    throw new Error("SQLite source contains an unsupported column identifier.");
  }
  return `"${value}"`;
}

function normalizeValue(value: unknown): TursoValue {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return value;
  }
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Uint8Array) return new Uint8Array(value);
  throw new Error("SQLite source contains an unsupported value type.");
}

function canonicalValue(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "bigint") return `bigint:${value.toString()}`;
  if (value instanceof Uint8Array) return `blob:${Buffer.from(value).toString("base64")}`;
  return `${typeof value}:${String(value)}`;
}

function checksumRows(columns: string[], rows: unknown[]): string {
  const hash = createHash("sha256");
  hash.update(columns.join("|"));
  for (const row of rows) {
    const record = row as Record<string, unknown>;
    hash.update("\n");
    hash.update(JSON.stringify(columns.map((column) => canonicalValue(record[column]))));
  }
  return hash.digest("hex");
}

function sourceTableExists(source: SqliteSource, table: string): boolean {
  return Boolean(
    source.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?"
    ).get(table)
  );
}

export async function importSqliteToTurso(
  source: SqliteSource,
  target: MigrationDatabase,
  sourceId = "sqlite-to-turso-v1"
): Promise<SqliteImportResult> {
  await target.execute(
    `CREATE TABLE IF NOT EXISTS pashuvaani_data_imports (
      source_id TEXT NOT NULL,
      table_name TEXT NOT NULL,
      checksum TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      completed_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (source_id, table_name)
    )`
  );

  for (const required of ["farms", "users", "farm_members", "animals"]) {
    if (!sourceTableExists(source, required)) {
      throw new Error(`SQLite source is missing required table: ${required}`);
    }
  }

  const imported: SqliteImportResult["imported"] = [];
  const skipped: SqliteImportResult["skipped"] = [];

  for (const table of IMPORT_TABLES) {
    if (!sourceTableExists(source, table)) continue;

    const columns = (source.prepare(`PRAGMA table_info(${table})`).all() as SqliteColumn[])
      .map((column) => column.name);
    if (!columns.length) continue;

    if ((TENANT_TABLES as readonly string[]).includes(table) && !columns.includes("farm_id")) {
      throw new Error(
        `SQLite source table '${table}' has no farm_id. Run the V2 SQLite migrations before importing.`
      );
    }

    const quotedColumns = columns.map(quoteIdentifier);
    const rows = source.prepare(`SELECT * FROM ${quoteIdentifier(table)}`).all() as Array<Record<string, unknown>>;
    const checksum = checksumRows(columns, rows);

    const ledgerResult = await target.execute<ImportLedgerRow>(
      "SELECT checksum, row_count FROM pashuvaani_data_imports WHERE source_id = ? AND table_name = ? LIMIT 1",
      [sourceId, table]
    );
    const ledger = ledgerResult.rows[0];
    if (ledger) {
      if (ledger.checksum !== checksum || Number(ledger.row_count) !== rows.length) {
        throw new Error(
          `SQLite source table '${table}' changed after import. Do not rerun against a modified source database.`
        );
      }
      skipped.push({ table, rows: rows.length });
      continue;
    }

    const countResult = await target.execute<{ count: number }>(
      `SELECT COUNT(*) AS count FROM ${quoteIdentifier(table)}`
    );
    if (Number(countResult.rows[0]?.count ?? 0) > 0) {
      throw new Error(
        `Target table '${table}' is not empty and has no import ledger. Use a fresh Turso database or reconcile it manually.`
      );
    }

    await target.transaction(async (transaction) => {
      const chunkSize = Math.max(1, Math.floor(900 / columns.length));
      for (let offset = 0; offset < rows.length; offset += chunkSize) {
        const chunk = rows.slice(offset, offset + chunkSize);
        if (!chunk.length) continue;
        const rowPlaceholders = `(${columns.map(() => "?").join(", ")})`;
        const placeholders = chunk.map(() => rowPlaceholders).join(", ");
        const values = chunk.flatMap((row) =>
          columns.map((column) => normalizeValue(row[column]))
        );
        await transaction.execute(
          `INSERT INTO ${quoteIdentifier(table)} (${quotedColumns.join(", ")}) VALUES ${placeholders}`,
          values
        );
      }

      await transaction.execute(
        `INSERT INTO pashuvaani_data_imports
          (source_id, table_name, checksum, row_count)
         VALUES (?, ?, ?, ?)`,
        [sourceId, table, checksum, rows.length]
      );
    });

    imported.push({ table, rows: rows.length });
  }

  const foreignKeyCheck = await target.execute(
    "PRAGMA foreign_key_check"
  );
  if (foreignKeyCheck.rows.length) {
    throw new Error("Turso import completed with foreign-key violations. Do not switch the application to Turso.");
  }

  return { imported, skipped };
}

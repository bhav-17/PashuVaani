import { createHash } from "node:crypto";
import type { TursoHttpClient, TursoQueryResult, TursoValue } from "./turso-http.ts";

export interface DatabaseMigration {
  id: string;
  name: string;
  statements: readonly string[];
}

export interface MigrationTransaction {
  execute<Row extends object = Record<string, unknown>>(
    sql: string,
    args?: TursoValue[]
  ): Promise<TursoQueryResult<Row>>;
}

export interface MigrationDatabase {
  execute<Row extends object = Record<string, unknown>>(
    sql: string,
    args?: TursoValue[]
  ): Promise<TursoQueryResult<Row>>;
  transaction<T>(work: (transaction: MigrationTransaction) => Promise<T>): Promise<T>;
}

export interface MigrationRunResult {
  applied: string[];
  skipped: string[];
}

function checksumMigration(migration: DatabaseMigration): string {
  return createHash("sha256")
    .update(migration.statements.join("\n-- statement boundary --\n"))
    .digest("hex");
}

function validateMigrations(migrations: readonly DatabaseMigration[]): void {
  const seen = new Set<string>();
  for (const migration of migrations) {
    if (!/^\d{4,}_[a-z0-9-]+$/.test(migration.id)) {
      throw new Error(`Invalid migration ID: ${migration.id}`);
    }
    if (seen.has(migration.id)) {
      throw new Error(`Duplicate migration ID: ${migration.id}`);
    }
    if (!migration.name.trim() || migration.statements.length === 0) {
      throw new Error(`Migration ${migration.id} must include a name and at least one SQL statement.`);
    }
    if (migration.statements.some((statement) => !statement.trim())) {
      throw new Error(`Migration ${migration.id} contains an empty SQL statement.`);
    }
    seen.add(migration.id);
  }
}

export async function runTursoMigrations(
  database: MigrationDatabase | TursoHttpClient,
  migrations: readonly DatabaseMigration[]
): Promise<MigrationRunResult> {
  validateMigrations(migrations);
  const ordered = [...migrations].sort((a, b) => a.id.localeCompare(b.id));

  await database.execute(
    `CREATE TABLE IF NOT EXISTS pashuvaani_schema_migrations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      checksum TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`
  );

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const migration of ordered) {
    const checksum = checksumMigration(migration);
    const preflightStatements = migration.statements.filter((statement) =>
      /^\\s*PRAGMA\\s+foreign_keys\\s*=/i.test(statement)
    );
    for (const statement of preflightStatements) {
      await database.execute(statement);
    }
    const outcome = await database.transaction(async (transaction) => {
      const existing = await transaction.execute<{ checksum: string }>(
        "SELECT checksum FROM pashuvaani_schema_migrations WHERE id = ? LIMIT 1",
        [migration.id]
      );
      const row = existing.rows[0];
      if (row) {
        if (row.checksum !== checksum) {
          throw new Error(
            `Migration ${migration.id} has changed after being applied. Create a new migration instead.`
          );
        }
        return "skipped" as const;
      }

      for (const statement of migration.statements) {
        if (/^\\s*PRAGMA\\s+foreign_keys\\s*=/i.test(statement)) continue;
        await transaction.execute(statement);
      }
      await transaction.execute(
        "INSERT INTO pashuvaani_schema_migrations (id, name, checksum) VALUES (?, ?, ?)",
        [migration.id, migration.name, checksum]
      );
      return "applied" as const;
    });

    (outcome === "applied" ? applied : skipped).push(migration.id);
  }

  return { applied, skipped };
}

import { DatabaseSync } from "node:sqlite";
import { getDatabaseConfig } from "../src/lib/db/config.ts";
import { getTursoClient } from "../src/lib/db/turso-client.ts";
import type { TursoHttpClient } from "../src/lib/db/turso-http.ts";

export const MIGRATION_TABLES = [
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

export interface TableCountComparison {
  table: (typeof MIGRATION_TABLES)[number];
  sourceCount: number;
  targetCount: number;
  matches: boolean;
}

export interface MigrationVerification {
  tables: TableCountComparison[];
  sourceForeignKeyErrors: number;
  targetForeignKeyErrors: number;
  ok: boolean;
}

function countValue(value: unknown): number {
  const count = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error("Database returned an invalid row count.");
  }
  return count;
}

export async function verifyTursoMigration(
  sourcePath: string,
  target: Pick<TursoHttpClient, "execute">
): Promise<MigrationVerification> {
  const source = new DatabaseSync(sourcePath);
  try {
    const integrity = source.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    if (integrity.length !== 1 || integrity[0].integrity_check !== "ok") {
      throw new Error("Source SQLite database failed its integrity check.");
    }

    const sourceForeignKeyErrors = source.prepare("PRAGMA foreign_key_check").all().length;
    const tables: TableCountComparison[] = [];

    for (const table of MIGRATION_TABLES) {
      const sourceRow = source.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get() as { count: unknown };
      const targetResult = await target.execute<{ count: unknown }>(
        `SELECT COUNT(*) AS count FROM "${table}"`
      );
      const targetRow = targetResult.rows[0];
      if (!targetRow) throw new Error(`Turso did not return a row count for ${table}.`);
      const sourceCount = countValue(sourceRow.count);
      const targetCount = countValue(targetRow.count);
      tables.push({ table, sourceCount, targetCount, matches: sourceCount === targetCount });
    }

    const targetForeignKeys = await target.execute("PRAGMA foreign_key_check");
    const targetForeignKeyErrors = targetForeignKeys.rows.length;
    return {
      tables,
      sourceForeignKeyErrors,
      targetForeignKeyErrors,
      ok:
        tables.every((table) => table.matches) &&
        sourceForeignKeyErrors === 0 &&
        targetForeignKeyErrors === 0,
    };
  } finally {
    source.close();
  }
}

async function main() {
  const config = getDatabaseConfig();
  if (config.provider !== "turso") {
    throw new Error("Set PASHUVAANI_DATABASE_PROVIDER=turso before verifying a migration.");
  }
  const args = process.argv.slice(2);
  const sourceIndex = args.indexOf("--source");
  const sourcePath = sourceIndex >= 0 ? args[sourceIndex + 1] : process.env.PASHUVAANI_DB_PATH || "./data/pashuvaani.db";
  if (!sourcePath || sourcePath.startsWith("--")) {
    throw new Error("Usage: npm run db:verify:turso -- --source ./data/pashuvaani.db");
  }

  const result = await verifyTursoMigration(sourcePath, getTursoClient());
  for (const table of result.tables) {
    process.stdout.write(
      `${table.matches ? "OK" : "MISMATCH"} ${table.table}: SQLite=${table.sourceCount} Turso=${table.targetCount}\n`
    );
  }
  process.stdout.write(
    `Foreign keys: SQLite=${result.sourceForeignKeyErrors} Turso=${result.targetForeignKeyErrors}\n`
  );
  if (!result.ok) process.exitCode = 1;
  else process.stdout.write("Migration verification passed.\n");
}

if (process.argv[1]?.endsWith("verify-turso-migration.ts")) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown verification error.";
    process.stderr.write(`Turso migration verification failed: ${message}\n`);
    process.exitCode = 1;
  });
}
